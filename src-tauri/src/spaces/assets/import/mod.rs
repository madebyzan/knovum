pub(crate) mod commands;
pub(crate) mod commit;
pub(in crate::spaces) mod copy;
pub(in crate::spaces) mod geometry;
pub(in crate::spaces) mod markdown;
pub(crate) mod mcp_resource;
pub(crate) mod media;
pub(crate) mod prepare;
pub(crate) mod registry;
pub(crate) mod web;

pub(crate) fn reserve_maintenance(
) -> Result<[crate::foundation::job_registry::JobAdmissionReservation; 2], String> {
    let imports = registry::reserve_maintenance()?;
    let media = media::reserve_maintenance()?;
    Ok([imports, media])
}
