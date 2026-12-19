#[cfg(unix)]
mod unix;
#[cfg(windows)]
mod windows;

#[cfg(unix)]
pub(crate) use unix::KillHandle;
#[cfg(windows)]
pub(crate) use windows::KillHandle;

#[cfg(windows)]
use super::windows_job::WindowsJob;
use tokio::process::Child;

pub(crate) struct ProcessTree(Option<KillHandle>);

impl ProcessTree {
    /// Takes ownership of everything `child` spawns: its process group on Unix, the job it is
    /// assigned to on Windows.
    pub(crate) fn new(child: &Child, #[cfg(windows)] job: WindowsJob) -> Result<Self, String> {
        #[cfg(unix)]
        let handle = KillHandle::for_tokio_child(child)?;
        #[cfg(windows)]
        let handle = KillHandle::for_tokio_child(child, job)?;
        Ok(Self(Some(handle)))
    }

    pub(crate) fn new_std(
        child: &std::process::Child,
        #[cfg(windows)] job: WindowsJob,
    ) -> Result<Self, String> {
        #[cfg(unix)]
        let handle = KillHandle::for_std_child(child)?;
        #[cfg(windows)]
        let handle = KillHandle::for_std_child(child, job)?;
        Ok(Self(Some(handle)))
    }

    pub(crate) fn handle(&self) -> KillHandle {
        self.0
            .as_ref()
            .expect("process tree has a kill handle")
            .clone()
    }

    pub(crate) fn try_handle(&self) -> Option<KillHandle> {
        self.0.clone()
    }

    pub(crate) fn terminate(&mut self) {
        if let Some(handle) = self.0.take() {
            handle.terminate();
        }
    }
}

impl Drop for ProcessTree {
    fn drop(&mut self) {
        self.terminate();
    }
}
