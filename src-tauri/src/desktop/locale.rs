use crate::preferences::LocalePreference;

pub(super) struct Labels {
    #[cfg(target_os = "macos")]
    pub menu: MenuLabels,
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    pub tray: TrayLabels,
    pub completed: &'static str,
    pub failed: &'static str,
}

#[cfg(target_os = "macos")]
pub(super) struct MenuLabels {
    pub check_for_updates: &'static str,
    pub command_palette: &'static str,
    pub settings: &'static str,
    pub edit: &'static str,
    pub undo: &'static str,
    pub redo: &'static str,
    pub cut: &'static str,
    pub copy: &'static str,
    pub paste: &'static str,
    pub select_all: &'static str,
    pub file: &'static str,
    pub new_space: &'static str,
    pub reopen_closed_tab: &'static str,
    pub close_tab: &'static str,
}

#[cfg(any(target_os = "macos", target_os = "windows"))]
pub(super) struct TrayLabels {
    pub quick_capture: &'static str,
    pub open_inbox: &'static str,
    pub recent_spaces: &'static str,
    pub show: &'static str,
    pub quit: &'static str,
}

pub(super) fn labels(locale: LocalePreference) -> Result<Labels, String> {
    use LocalePreference::*;
    let [_check_for_updates, _command_palette, _settings, _edit, _undo, _redo, _cut, _copy, _paste, _select_all, _file, _new_space, _reopen_closed_tab, _close_tab, _quick_capture, _open_inbox, _recent_spaces, _show, _quit, completed, failed] =
        match locale {
            System => {
                return Err(
                    "The system language must be resolved before updating desktop labels".into(),
                )
            }
            English => [
                "Check for Updates…", "Command Palette…", "Settings…",
                "Edit", "Undo", "Redo", "Cut", "Copy", "Paste", "Select All",
                "File", "New Space", "Reopen Closed Tab", "Close Tab",
                "Quick Capture…", "Open Inbox", "Recent Spaces",
                "Show Knovum", "Quit Knovum",
                "Task completed.", "Task failed. Open Task Center for details.",
            ],
            SimplifiedChinese => [
                "检查更新…", "命令面板…", "设置…",
                "编辑", "撤销", "重做", "剪切", "复制", "粘贴", "全选",
                "文件", "新建空间", "重新打开关闭的标签页", "关闭标签页",
                "快速捕获…", "打开收件箱", "最近空间",
                "显示知生知", "退出知生知",
                "任务已完成。", "任务失败。打开任务中心查看详情。",
            ],
            TraditionalChinese => [
                "檢查更新…", "命令面板…", "設定…",
                "編輯", "還原", "重做", "剪下", "複製", "貼上", "全選",
                "檔案", "新增空間", "重新開啟已關閉的分頁", "關閉分頁",
                "快速擷取…", "開啟收件匣", "最近空間",
                "顯示知生知", "結束知生知",
                "任務已完成。", "任務失敗。開啟任務中心查看詳情。",
            ],
            Japanese => [
                "アップデートを確認…", "コマンドパレット…", "設定…",
                "編集", "取り消す", "やり直す", "切り取り", "コピー", "貼り付け", "すべてを選択",
                "ファイル", "新しいスペース", "閉じたタブを再度開く", "タブを閉じる",
                "クイックキャプチャ…", "インボックスを開く", "最近のスペース",
                "Knovumを表示", "Knovumを終了",
                "タスクが完了しました。", "タスクが失敗しました。タスクセンターで詳細を確認してください。",
            ],
            Korean => [
                "업데이트 확인…", "명령 팔레트…", "설정…",
                "편집", "실행 취소", "다시 실행", "잘라내기", "복사", "붙여넣기", "전체 선택",
                "파일", "새 공간", "닫은 탭 다시 열기", "탭 닫기",
                "빠른 캡처…", "받은함 열기", "최근 공간",
                "Knovum 표시", "Knovum 종료",
                "작업이 완료되었습니다.", "작업이 실패했습니다. 작업 센터에서 자세한 내용을 확인하세요.",
            ],
            French => [
                "Vérifier les mises à jour…", "Palette de commandes…", "Réglages…",
                "Édition", "Annuler", "Rétablir", "Couper", "Copier", "Coller", "Tout sélectionner",
                "Fichier", "Nouvel espace", "Rouvrir l’onglet fermé", "Fermer l’onglet",
                "Capture rapide…", "Ouvrir la boîte de réception", "Espaces récents",
                "Afficher Knovum", "Quitter Knovum",
                "Tâche terminée.", "Échec de la tâche. Consultez le centre des tâches pour plus de détails.",
            ],
            German => [
                "Nach Updates suchen…", "Befehlspalette…", "Einstellungen…",
                "Bearbeiten", "Widerrufen", "Wiederholen", "Ausschneiden", "Kopieren", "Einfügen", "Alles auswählen",
                "Datei", "Neuer Wissensraum", "Geschlossenen Tab wieder öffnen", "Tab schließen",
                "Schnellerfassung…", "Posteingang öffnen", "Zuletzt verwendete Räume",
                "Knovum anzeigen", "Knovum beenden",
                "Aufgabe abgeschlossen.", "Aufgabe fehlgeschlagen. Weitere Informationen finden Sie im Aufgabencenter.",
            ],
            Spanish => [
                "Buscar actualizaciones…", "Paleta de comandos…", "Ajustes…",
                "Edición", "Deshacer", "Rehacer", "Cortar", "Copiar", "Pegar", "Seleccionar todo",
                "Archivo", "Nuevo espacio", "Reabrir pestaña cerrada", "Cerrar pestaña",
                "Captura rápida…", "Abrir bandeja de entrada", "Espacios recientes",
                "Mostrar Knovum", "Salir de Knovum",
                "Tarea completada.", "La tarea ha fallado. Consulta el centro de tareas para ver los detalles.",
            ],
            BrazilianPortuguese => [
                "Verificar atualizações…", "Paleta de comandos…", "Configurações…",
                "Editar", "Desfazer", "Refazer", "Recortar", "Copiar", "Colar", "Selecionar tudo",
                "Arquivo", "Novo espaço", "Reabrir aba fechada", "Fechar aba",
                "Captura rápida…", "Abrir caixa de entrada", "Espaços recentes",
                "Mostrar Knovum", "Sair do Knovum",
                "Tarefa concluída.", "A tarefa falhou. Abra a central de tarefas para ver os detalhes.",
            ],
            Italian => [
                "Verifica aggiornamenti…", "Tavolozza dei comandi…", "Impostazioni…",
                "Modifica", "Annulla", "Ripristina", "Taglia", "Copia", "Incolla", "Seleziona tutto",
                "File", "Nuovo spazio", "Riapri scheda chiusa", "Chiudi scheda",
                "Acquisizione rapida…", "Apri posta in arrivo", "Spazi recenti",
                "Mostra Knovum", "Esci da Knovum",
                "Attività completata.", "L’attività non è riuscita. Apri il centro attività per i dettagli.",
            ],
            Russian => [
                "Проверить наличие обновлений…", "Палитра команд…", "Настройки…",
                "Правка", "Отменить", "Повторить", "Вырезать", "Копировать", "Вставить", "Выделить все",
                "Файл", "Новое пространство", "Открыть закрытую вкладку", "Закрыть вкладку",
                "Быстрый захват…", "Открыть входящие", "Недавние пространства",
                "Показать Knovum", "Выйти из Knovum",
                "Задача завершена.", "Задача не выполнена. Подробности — в центре задач.",
            ],
        };
    Ok(Labels {
        #[cfg(target_os = "macos")]
        menu: MenuLabels {
            check_for_updates: _check_for_updates,
            command_palette: _command_palette,
            settings: _settings,
            edit: _edit,
            undo: _undo,
            redo: _redo,
            cut: _cut,
            copy: _copy,
            paste: _paste,
            select_all: _select_all,
            file: _file,
            new_space: _new_space,
            reopen_closed_tab: _reopen_closed_tab,
            close_tab: _close_tab,
        },
        #[cfg(any(target_os = "macos", target_os = "windows"))]
        tray: TrayLabels {
            quick_capture: _quick_capture,
            open_inbox: _open_inbox,
            recent_spaces: _recent_spaces,
            show: _show,
            quit: _quit,
        },
        completed,
        failed,
    })
}

#[cfg(test)]
#[path = "tests/locale.rs"]
mod tests;
