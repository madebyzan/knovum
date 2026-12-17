import { openDesktopFileDialog } from "../../../foundation/desktop/dialogs";
import { importSkill, exportSkill } from "./skill-operations";

export async function importSkillDirectory() {
  const path = await openDesktopFileDialog({ directory: true, multiple: false });
  if (typeof path === "string") return importSkill(path);
}

export async function exportSkillDirectory(skillId: string) {
  const path = await openDesktopFileDialog({ directory: true, multiple: false });
  if (typeof path === "string") await exportSkill(skillId, path);
}
