use std::sync::Arc;

use tokio::process::Child;

use super::super::windows_job::WindowsJob;

#[derive(Clone)]
pub(crate) struct KillHandle(Arc<WindowsJob>);

impl KillHandle {
    pub(super) fn for_tokio_child(child: &Child, job: WindowsJob) -> Result<Self, String> {
        job.assign(child)?;
        Ok(Self(Arc::new(job)))
    }

    pub(super) fn for_std_child(
        child: &std::process::Child,
        job: WindowsJob,
    ) -> Result<Self, String> {
        job.assign_std(child)?;
        Ok(Self(Arc::new(job)))
    }

    pub(crate) fn terminate(&self) {
        self.0.terminate();
    }
}
