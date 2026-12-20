use docx_rs::{AlignmentType, Shading, ShdType, Table, TableCell, TableRow};

use super::super::document::{Alignment, Table as DocumentTable};
use super::{super::images::Images, inlines};

pub(super) fn render(table: &DocumentTable, images: &Images) -> Result<Table, String> {
    let mut rows = Vec::new();
    for (index, row) in std::iter::once(&table.header)
        .chain(&table.rows)
        .enumerate()
    {
        let mut cells = Vec::new();
        for (value, column_align) in row.iter().zip(&table.alignments) {
            let paragraph = if index == 0 {
                inlines::header_paragraph(&value.content, images)?.keep_next(true)
            } else {
                inlines::paragraph(&value.content, images)?
            };
            let paragraph = paragraph.style("KnovumBody").align(
                match value.effective_alignment(*column_align) {
                    Alignment::Left => AlignmentType::Left,
                    Alignment::Center => AlignmentType::Center,
                    Alignment::Right => AlignmentType::Right,
                },
            );
            let mut cell = TableCell::new().add_paragraph(paragraph);
            if let Some(tone) = value.tone {
                cell = cell.shading(Shading::new().shd_type(ShdType::Clear).fill(tone.hex()));
            }
            cells.push(cell);
        }
        rows.push(TableRow::new(cells));
    }
    Ok(Table::new(rows))
}
