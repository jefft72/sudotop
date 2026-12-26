use crate::{history::Result, models::*, process::output};
use std::{
    collections::{BTreeSet, HashMap},
    path::{Path, PathBuf},
    process::Command,
};

fn git(dir: &Path, args: &[&str]) -> Result<String> {
    let mut cmd = Command::new("git");
    cmd.current_dir(dir)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_NO_LAZY_FETCH", "1")
        .args([
            "--no-pager",
            "--no-optional-locks",
            "-c",
            "core.fsmonitor=false",
            "-c",
            "color.ui=false",
            "-c",
            "core.hooksPath=/dev/null",
            "-c",
            "core.quotePath=false",
        ])
        .args(args);
    output(&mut cmd, false, 4, 2_000_000)
}
pub fn roots(paths: &[String]) -> Result<Vec<String>> {
    let mut out = BTreeSet::new();
    for text in paths {
        let p = if let Some(rest) = text.strip_prefix("~/") {
            PathBuf::from(std::env::var_os("HOME").ok_or("Home folder unavailable")?).join(rest)
        } else {
            PathBuf::from(text)
        };
        if !p.is_absolute() || !p.is_dir() {
            return Err(format!("Folder not found: {text}"));
        }
        let full = p.canonicalize().map_err(|e| e.to_string())?;
        if full.parent().is_none() {
            return Err("Choose a project directory".into());
        }
        out.insert(full.to_string_lossy().into_owned());
    }
    Ok(out.into_iter().collect())
}
fn directories(paths: &[String]) -> BTreeSet<PathBuf> {
    let mut dirs = BTreeSet::new();
    for root in paths {
        let dir = Path::new(root);
        if dir.is_symlink() {
            continue;
        }
        if dir.join(".git").exists() {
            dirs.insert(dir.to_owned());
            continue;
        }
        if let Ok(items) = dir.read_dir() {
            for entry in items.flatten().take(2000) {
                if entry.file_type().is_ok_and(|t| t.is_dir()) && entry.path().join(".git").exists()
                {
                    dirs.insert(entry.path());
                }
            }
        }
    }
    dirs
}
fn commits(dir: &Path) -> Vec<LogEntry> {
    git(
        dir,
        &["log", "-100", "--format=%H%x1f%h%x1f%ct%x1f%an%x1f%D%x1f%s"],
    )
    .unwrap_or_default()
    .lines()
    .filter_map(|l| {
        let mut f = l.splitn(6, '\x1f');
        Some(LogEntry {
            hash: f.next()?.into(),
            short: f.next()?.into(),
            ts: f.next()?.parse().ok()?,
            author: f.next()?.into(),
            refs: f.next()?.into(),
            subject: f.next()?.into(),
        })
    })
    .collect()
}
fn languages(dir: &Path) -> Vec<LanguageStat> {
    let mut bytes = HashMap::new();
    for line in git(dir, &["ls-tree", "-r", "-l", "-z", "HEAD"])
        .unwrap_or_default()
        .split('\0')
    {
        let Some((meta, file)) = line.split_once('\t') else {
            continue;
        };
        let Some(size) = meta
            .split_whitespace()
            .next_back()
            .and_then(|s| s.parse::<u64>().ok())
        else {
            continue;
        };
        let name = match file.rsplit('.').next().unwrap_or("") {
            "ts" | "tsx" => "TypeScript",
            "js" | "mjs" | "jsx" => "JavaScript",
            "rs" => "Rust",
            "py" => "Python",
            "go" => "Go",
            "rb" => "Ruby",
            "java" => "Java",
            "swift" => "Swift",
            "kt" => "Kotlin",
            "cs" => "C#",
            "m" | "mm" => "Objective-C",
            "h" | "c" => "C",
            "cpp" | "cc" => "C++",
            "css" | "scss" => "CSS",
            "html" => "HTML",
            "vue" => "Vue",
            "sh" | "bash" => "Shell",
            "sql" => "SQL",
            "php" => "PHP",
            _ => continue,
        };
        *bytes.entry(name.to_string()).or_insert(0) += size;
    }
    let mut items: Vec<_> = bytes
        .into_iter()
        .map(|(name, bytes)| LanguageStat { name, bytes })
        .collect();
    items.sort_by_key(|s| std::cmp::Reverse(s.bytes));
    items
}
fn counts(s: &str) -> (Option<i64>, Option<i64>) {
    let parse = |word: &str| {
        s.split_once(word)
            .and_then(|(_, v)| v.split(|c: char| !c.is_ascii_digit()).next()?.parse().ok())
    };
    if s.contains("gone") {
        return (None, None);
    }
    (
        Some(parse("ahead ").unwrap_or(0)),
        Some(parse("behind ").unwrap_or(0)),
    )
}
fn summary(dir: &Path, old: Option<&RepoSummary>) -> RepoSummary {
    let mut s = RepoSummary {
        path: dir.to_string_lossy().into_owned(),
        name: dir
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned(),
        ..Default::default()
    };
    let status = match git(
        dir,
        &[
            "status",
            "--porcelain=v1",
            "-b",
            "--untracked-files=normal",
            "--ignore-submodules=all",
        ],
    ) {
        Ok(v) => v,
        Err(e) => {
            s.error = Some(e);
            return s;
        }
    };
    let mut lines = status.lines();
    let head = lines
        .next()
        .unwrap_or("")
        .trim_start_matches("## ")
        .trim_start_matches("No commits yet on ");
    s.detached = head.starts_with("HEAD ");
    if !s.detached {
        s.branch = Some(head.split("...").next().unwrap_or(head).into())
    }
    if head.contains("...") {
        (s.ahead, s.behind) = counts(head)
    }
    for line in lines {
        if line.starts_with("??") {
            s.untracked_count += 1
        } else {
            if !line.starts_with(' ') {
                s.staged_count += 1
            }
            if line.as_bytes().get(1) != Some(&b' ') {
                s.dirty_count += 1
            }
        }
    }
    let head = git(dir, &["rev-parse", "--verify", "HEAD"]).unwrap_or_default();
    if let Some(prev) = old.filter(|r| {
        r.last_commit
            .as_ref()
            .is_some_and(|v| v.hash == head.trim())
    }) {
        s.last_commit = prev.last_commit.clone();
        s.languages = prev.languages.clone();
        s.contributors = prev.contributors.clone();
        s.commit_count_30d = prev.commit_count_30d;
    } else if !head.is_empty() {
        let log = commits(dir);
        s.last_commit = log.first().map(|v| CommitSummary {
            hash: v.hash.clone(),
            subject: v.subject.clone(),
            author: v.author.clone(),
            ts: v.ts,
        });
        let mut authors = HashMap::new();
        for c in log {
            *authors.entry(c.author).or_insert(0) += 1;
        }
        s.contributors = authors
            .into_iter()
            .map(|(name, commits)| Contributor { name, commits })
            .collect();
        s.contributors.sort_by_key(|a| std::cmp::Reverse(a.commits));
        s.commit_count_30d = git(dir, &["rev-list", "--count", "--since=30 days ago", "HEAD"])
            .unwrap_or_default()
            .trim()
            .parse()
            .unwrap_or_default();
        s.languages = languages(dir);
    }
    s
}
pub fn scan(paths: &[String], old: &[RepoSummary]) -> Vec<RepoSummary> {
    directories(paths)
        .into_iter()
        .take(64)
        .map(|dir| {
            let known = old.iter().find(|r| Path::new(&r.path) == dir);
            summary(&dir, known)
        })
        .collect()
}
pub fn detail(paths: &[String], path: &str) -> Result<RepoDetail> {
    let dir = Path::new(path);
    if !directories(paths).contains(dir) || dir.canonicalize().ok().as_deref() != Some(dir) {
        return Err("Directory is outside selected projects".into());
    }
    let summary = summary(dir, None);
    let log = commits(dir);
    let branches = git(
        dir,
        &[
            "for-each-ref",
            "--format=%(HEAD)%09%(refname:short)%09%(upstream)%09%(upstream:track)",
            "refs/heads",
        ],
    )
    .unwrap_or_default()
    .lines()
    .filter_map(|s| {
        let mut parts = s.split('\t');
        let current = parts.next()? == "*";
        let name = parts.next()?.to_string();
        let (ahead, behind) = if parts.next()?.is_empty() {
            (None, None)
        } else {
            counts(parts.next()?)
        };
        Some(BranchInfo {
            name,
            current,
            ahead,
            behind,
        })
    })
    .collect();
    let status_lines: Vec<_> = git(
        dir,
        &["status", "--porcelain=v1", "--ignore-submodules=all"],
    )?
    .lines()
    .map(String::from)
    .collect();
    let diff = |style: &str| {
        let mut args = vec![
            "diff",
            "--no-ext-diff",
            "--no-textconv",
            "--ignore-submodules=all",
            "--no-renames",
            style,
        ];
        if !log.is_empty() {
            args.push("HEAD")
        } else {
            args.push("--cached")
        }
        args.push("--");
        git(dir, &args).unwrap_or_else(|e| format!("Diff unavailable: {e}"))
    };
    let changes = diff("--numstat");
    let file_changes = changes
        .lines()
        .filter_map(|l| {
            let mut cols = l.splitn(3, '\t');
            let insertions = cols.next()?.parse().unwrap_or(0);
            let deletions = cols.next()?.parse().unwrap_or(0);
            let path = cols.next()?.to_string();
            let status = status_lines
                .iter()
                .find(|s| s.get(3..) == Some(path.as_str()))
                .and_then(|l| l.get(0..2))
                .unwrap_or("M")
                .trim()
                .into();
            Some(FileChange {
                path,
                status,
                insertions,
                deletions,
            })
        })
        .collect();
    let diff_stat = diff("--stat");
    let patch = diff("--patch").chars().take(60000).collect();
    Ok(RepoDetail {
        summary,
        log,
        branches,
        status_lines,
        file_changes,
        diff_stat,
        patch,
    })
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_selected_folders() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .to_str()
            .unwrap();
        assert!(detail(&[], root).is_err());
        if Path::new(root).join(".git").is_dir() {
            let dirs = vec![root.into()];
            let repo = detail(&dirs, root).unwrap();
            assert!(repo.summary.error.is_none());
            assert!(!repo.log.is_empty());
            assert!(repo.summary.languages.iter().any(|v| v.name == "Rust"));
        }
    }
    #[test]
    fn tracking() {
        assert_eq!(counts("a...b [ahead 1, behind 3]"), (Some(1), Some(3)));
        assert_eq!(counts("[gone]"), (None, None))
    }
}
