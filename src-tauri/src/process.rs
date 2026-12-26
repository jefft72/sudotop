use std::os::unix::process::CommandExt;
use std::{
    io::{Read, Write},
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};

// Only callers with a fixed executable and argument schema can reach this helper.
pub fn output(
    cmd: &mut Command,
    input: Option<&[u8]>,
    timeout: u64,
    limit: u64,
) -> Result<String, String> {
    let mut child = cmd
        .env("LC_ALL", "C")
        .env(
            "PATH",
            "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin",
        )
        .process_group(0)
        .stdin(if input.is_some() {
            Stdio::piped()
        } else {
            Stdio::null()
        })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;
    let start = Instant::now();
    let reader = |pipe: Box<dyn Read + Send>, cap: u64| {
        thread::spawn(move || {
            let mut bytes = vec![];
            let _ = pipe.take(cap + 1).read_to_end(&mut bytes);
            String::from_utf8_lossy(&bytes).into_owned()
        })
    };
    let stdout = reader(Box::new(child.stdout.take().unwrap()), limit);
    let stderr = reader(Box::new(child.stderr.take().unwrap()), 8192);
    if let Some(data) = input {
        let _ = child.stdin.take().unwrap().write_all(data);
    }
    loop {
        if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            let out = stdout.join().unwrap_or_default();
            let err = stderr.join().unwrap_or_default();
            if out.len() as u64 > limit {
                return Err("Output exceeds the display limit".into());
            }
            if !status.success() {
                return Err(err.lines().next().unwrap_or("Command failed").to_string());
            }
            return Ok(out);
        }
        if start.elapsed() > Duration::from_secs(timeout) {
            // This child owns a private process group, including any CLI helpers.
            unsafe {
                libc::kill(-(child.id() as i32), libc::SIGKILL);
            }
            let _ = child.wait();
            return Err("Local command timed out".into());
        }
        thread::sleep(Duration::from_millis(8));
    }
}
pub fn run(program: &str, args: &[&str]) -> Result<String, String> {
    output(Command::new(program).args(args), None, 4, 2_000_000)
}
