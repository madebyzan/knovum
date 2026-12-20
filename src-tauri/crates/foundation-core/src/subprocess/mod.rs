use std::process::ExitStatus;

pub struct SubprocessOutput {
    pub status: ExitStatus,
    pub diagnostics: Vec<String>,
}

pub fn diagnostic_error(lines: &[String], default_message: &str) -> String {
    let message = lines.join("\n").trim().to_owned();
    if message.is_empty() {
        default_message.to_owned()
    } else {
        message
    }
}

mod runner;
pub use runner::{
    spawn_managed, wait_managed_with_output, wait_managed_with_stderr, wait_with_output,
    wait_with_stderr,
};
pub mod diagnostic_lines;

#[cfg(test)]
mod tests;

pub mod process_tree;
#[cfg(windows)]
pub mod windows_job;
