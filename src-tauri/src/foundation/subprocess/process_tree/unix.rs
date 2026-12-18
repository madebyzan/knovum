use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};

use tokio::process::Child;

#[derive(Clone)]
pub(crate) struct KillHandle {
    process_group_id: i32,
    terminated: Arc<AtomicBool>,
}

impl KillHandle {
    pub(super) fn for_tokio_child(child: &Child) -> Result<Self, String> {
        let process_group_id = i32::try_from(
            child
                .id()
                .ok_or("worker_crashed: worker process id unavailable")?,
        )
        .map_err(|_| "worker_crashed: worker process id exceeds platform range")?;
        Ok(Self {
            process_group_id,
            terminated: Arc::new(AtomicBool::new(false)),
        })
    }

    pub(super) fn for_std_child(child: &std::process::Child) -> Result<Self, String> {
        let process_group_id = i32::try_from(child.id())
            .map_err(|_| "subprocess: child process id exceeds platform range")?;
        Ok(Self {
            process_group_id,
            terminated: Arc::new(AtomicBool::new(false)),
        })
    }

    pub(crate) fn terminate(&self) {
        if self.terminated.swap(true, Ordering::AcqRel) {
            return;
        }
        unsafe extern "C" {
            fn kill(pid: i32, signal: i32) -> i32;
        }
        let _ = unsafe { kill(-self.process_group_id, 9) };
    }
}
