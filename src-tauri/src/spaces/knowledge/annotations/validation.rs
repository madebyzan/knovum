use super::{
    AnnotationKind, AnnotationStyle, CreateNodeAnnotationRequest, InkStroke,
    UpdateNodeAnnotationRequest,
};
use crate::spaces::knowledge::provenance;
use knovum_documents::locator;

const MAX_BODY_CHARS: usize = 64_000;
const MAX_INK_STROKES: usize = 256;
const MAX_INK_POINTS_PER_STROKE: usize = 4_096;
const MAX_TOTAL_INK_POINTS: usize = 32_768;

pub(super) fn validate_create(request: &CreateNodeAnnotationRequest) -> Result<(), String> {
    if request.id.trim().is_empty() {
        return Err("Annotation ID is required".into());
    }
    if request.space_id.trim().is_empty() || request.node_id.trim().is_empty() {
        return Err("Annotation spaceId and nodeId are required".into());
    }
    if request.source_revision.trim().is_empty() {
        return Err("Annotation sourceRevision is required".into());
    }
    locator::validate(&request.locator, Some(&request.source_revision))?;
    provenance::validation::validate_quote(&request.quote)?;
    validate_body(&request.body)?;
    validate_style(request.kind, &request.style)
}

pub(super) fn validate_update(
    kind: AnnotationKind,
    request: &UpdateNodeAnnotationRequest,
) -> Result<(), String> {
    if request.space_id.trim().is_empty() || request.annotation_id.trim().is_empty() {
        return Err("Annotation spaceId and annotationId are required".into());
    }
    if request.body.is_none() && request.style.is_none() && request.promoted_node_id.is_none() {
        return Err("Annotation update requires body, style, or promotedNodeId".into());
    }
    if let Some(body) = request.body.as_deref() {
        validate_body(body)?;
    }
    if let Some(style) = request.style.as_ref() {
        validate_style(kind, style)?;
    }
    Ok(())
}

fn validate_body(body: &str) -> Result<(), String> {
    if body.encode_utf16().count() > MAX_BODY_CHARS {
        return Err(format!(
            "Annotation body exceeds the maximum of {MAX_BODY_CHARS} characters"
        ));
    }
    Ok(())
}

fn validate_style(kind: AnnotationKind, style: &AnnotationStyle) -> Result<(), String> {
    if let Some(color) = style.color.as_deref() {
        if !is_hex_color(color) {
            return Err("Annotation color must be a #rrggbb hex value".into());
        }
    }
    if let Some(width) = style.stroke_width {
        if !width.is_finite() || !(0.5..=32.0).contains(&width) {
            return Err("Annotation strokeWidth must be between 0.5 and 32".into());
        }
    }
    match (kind, style.ink_strokes.as_deref()) {
        (AnnotationKind::Ink, Some(strokes)) => validate_ink_strokes(strokes),
        (AnnotationKind::Ink, None) => {
            Err("Ink annotations require non-empty style.inkStrokes".into())
        }
        (_, Some(_)) => Err("Only ink annotations may carry style.inkStrokes".into()),
        (_, None) => Ok(()),
    }
}

fn validate_ink_strokes(strokes: &[InkStroke]) -> Result<(), String> {
    if strokes.is_empty() || strokes.len() > MAX_INK_STROKES {
        return Err(format!(
            "Ink annotations must contain between 1 and {MAX_INK_STROKES} strokes"
        ));
    }
    let mut total_points = 0usize;
    for stroke in strokes {
        if stroke.points.len() < 2 || stroke.points.len() > MAX_INK_POINTS_PER_STROKE {
            return Err(format!(
                "Each ink stroke must contain between 2 and {MAX_INK_POINTS_PER_STROKE} points"
            ));
        }
        total_points += stroke.points.len();
        if total_points > MAX_TOTAL_INK_POINTS {
            return Err(format!(
                "Ink annotations exceed the maximum of {MAX_TOTAL_INK_POINTS} total points"
            ));
        }
        for point in &stroke.points {
            if !point.x.is_finite()
                || !point.y.is_finite()
                || !(0.0..=1.0).contains(&point.x)
                || !(0.0..=1.0).contains(&point.y)
            {
                return Err("Ink stroke points must use normalized coordinates in [0, 1]".into());
            }
        }
    }
    Ok(())
}

fn is_hex_color(value: &str) -> bool {
    let bytes = value.as_bytes();
    bytes.len() == 7 && bytes[0] == b'#' && bytes[1..].iter().all(u8::is_ascii_hexdigit)
}
