mod target;
use crate::ai::{capabilities::image, contracts::ModelExecutionTarget};
pub(super) use target::local_capability;
pub(super) use target::{resolve, ResolvedImageTarget};

/// A remote image operation hands the model an image and an instruction, so the
/// model supports it exactly when its spec says it reads a reference image.
pub(super) fn supports_remote_operations(target: &ModelExecutionTarget) -> bool {
    image::accepts_reference(target)
}

#[cfg(test)]
mod tests;
