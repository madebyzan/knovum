import { useMutation, useQuery } from "@tanstack/vue-query";
import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { skillQuery } from "../../../foundation/extensions/extension-query";
import {
  readSkill,
  createSkill,
  saveSkillRevision,
  deleteSkill,
} from "../../../foundation/extensions/skill-operations";
import { useSettingsEditorLeave } from "../../../foundation/lifecycle/use-settings-editor-leave";
import type { SkillContent } from "../../../shared/contracts/generated/extensions/SkillContent";
import { confirmAction } from "../../../shared/ui/confirm-action";
import { useExtensionChanges } from "../use-extension-changes";

export function useSkillEditing() {
  const { t } = useI18n();
  const query = useQuery(skillQuery);
  const changes = useExtensionChanges();
  const reading = useMutation({
    mutationFn: readSkill,
    onSuccess: (content) => {
      selected.value = content;
      name.value = content.skill.name;
      markdown.value = content.markdown;
      initialMarkdown.value = content.markdown;
      initialName.value = content.skill.name;
      editing.value = true;
    },
  });
  const selected = shallowRef<SkillContent>();
  const name = shallowRef("");
  const markdown = shallowRef("");
  const editing = shallowRef(false);
  const initialMarkdown = shallowRef("");
  const initialName = shallowRef("");
  const dirty = computed(
    () => editing.value && (markdown.value !== initialMarkdown.value || name.value !== initialName.value),
  );
  function create() {
    selected.value = undefined;
    name.value = "";
    markdown.value = "---\nname: \ndescription: \n---\n\n";
    initialMarkdown.value = markdown.value;
    initialName.value = name.value;
    editing.value = true;
  }
  async function save() {
    await changes.track(async () => {
      const change = selected.value
        ? await saveSkillRevision(selected.value.skill.id, selected.value.skill.digest, markdown.value)
        : await createSkill(name.value, markdown.value);
      editing.value = false;
      return change;
    });
  }
  const closeEditor = useSettingsEditorLeave({
    pending: changes.pendingChange,
    dirty: () => dirty.value,
    confirmDiscard,
    close() {
      editing.value = false;
    },
  });
  async function deletePersonalSkill(skillId: string, skillName: string) {
    if (
      await confirmAction({
        title: t("extensions.skills.delete.title", { name: skillName }),
        description: t("extensions.skills.delete.description"),
        confirmLabel: t("common.delete"),
        danger: true,
      })
    )
      changes.track(() => deleteSkill(skillId));
  }
  function confirmDiscard() {
    return confirmAction({
      title: t("extensions.skills.discard.title"),
      description: t("extensions.skills.discard.description"),
      confirmLabel: t("common.discardChanges"),
      danger: true,
    });
  }
  const busy = computed(() => changes.isPending.value || reading.isPending.value);

  return {
    query,
    changes,
    reading,
    selected,
    name,
    markdown,
    editing,
    busy,
    create,
    save,
    closeEditor,
    deletePersonalSkill,
  };
}
