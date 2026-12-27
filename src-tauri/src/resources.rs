use crate::models::{Resources, Thermal};
use std::{sync::mpsc, thread, time::Duration};

unsafe extern "C" {
    fn sudotop_benchmark_sample(used: *mut u64) -> i32;
}

impl Resources {
    fn record(&mut self, used: u64, level: i32, first: bool) {
        let bytes = (used > 0).then_some(used);
        let thermal = match level {
            0 => Some(Thermal::Nominal),
            1 => Some(Thermal::Fair),
            2 => Some(Thermal::Serious),
            3 => Some(Thermal::Critical),
            _ => None,
        };
        if first {
            self.baseline_bytes = bytes;
            self.thermal_start = thermal;
        }
        self.peak_bytes = self.peak_bytes.max(bytes);
        self.thermal_peak = self.thermal_peak.max(thermal);
        self.thermal_end = thermal;
    }

    fn sample(&mut self, first: bool) {
        let mut used = 0;
        // The host writes one u64 and returns the NSProcessInfo thermal state.
        let level = unsafe { sudotop_benchmark_sample(&mut used) };
        self.record(used, level, first);
    }
}

// Include the initial model load, even before the first streamed token.
pub fn measure<T>(run: impl FnOnce() -> T) -> (T, Resources) {
    let mut readings = Resources::default();
    readings.sample(true);
    let result = thread::scope(|scope| {
        let (done, wait) = mpsc::channel::<()>();
        let samples = &mut readings;
        scope.spawn(move || {
            while wait
                .recv_timeout(Duration::from_millis(500))
                .is_err_and(|e| e == mpsc::RecvTimeoutError::Timeout)
            {
                samples.sample(false);
            }
        });
        let result = run();
        drop(done);
        result
    });
    readings.sample(false);
    (result, readings)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn samples_mac_memory_and_thermal_state_around_a_request() {
        let (value, readings) = measure(|| 42);
        assert_eq!(value, 42);
        assert!(readings.baseline_bytes.is_some_and(|v| v > 0));
        assert!(readings.peak_bytes >= readings.baseline_bytes);
        assert!(readings.thermal_start.is_some() && readings.thermal_end.is_some());
    }

    #[test]
    fn transient_spikes_survive_cooldown_and_missing_samples() {
        let mut r = Resources::default();
        r.record(7, 0, true);
        r.record(12, 2, false);
        r.record(0, -1, false);
        r.record(9, 1, false);
        assert_eq!(r.baseline_bytes, Some(7));
        assert_eq!(r.peak_bytes, Some(12));
        assert_eq!(r.thermal_start, Some(Thermal::Nominal));
        assert_eq!(r.thermal_peak, Some(Thermal::Serious));
        assert_eq!(r.thermal_end, Some(Thermal::Fair));
    }
}
