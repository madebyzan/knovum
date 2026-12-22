use crate::preferences::LocalePreference;

pub(crate) fn for_locale(locale: LocalePreference) -> (&'static str, &'static str) {
    use LocalePreference::*;
    match locale {
        SimplifiedChinese => ("知生知通知已开启", "收到桌面提醒时，将在此显示通知。"),
        TraditionalChinese => ("知生知通知已開啟", "收到桌面提醒時，將在此顯示通知。"),
        Japanese => (
            "Knovumの通知が有効です",
            "デスクトップ通知が届くとここに表示されます。",
        ),
        Korean => (
            "Knovum 알림이 켜져 있습니다",
            "데스크톱 알림이 도착하면 여기에 표시됩니다.",
        ),
        French => (
            "Les notifications Knovum sont activées",
            "Les notifications de bureau apparaîtront ici.",
        ),
        German => (
            "Knovum-Benachrichtigungen sind aktiv",
            "Desktop-Benachrichtigungen erscheinen hier.",
        ),
        Spanish => (
            "Las notificaciones de Knovum están activadas",
            "Las notificaciones de escritorio aparecerán aquí.",
        ),
        BrazilianPortuguese => (
            "As notificações do Knovum estão ativas",
            "As notificações na área de trabalho aparecerão aqui.",
        ),
        Italian => (
            "Le notifiche di Knovum sono attive",
            "Le notifiche desktop verranno mostrate qui.",
        ),
        Russian => (
            "Уведомления Knovum включены",
            "Уведомления рабочего стола будут появляться здесь.",
        ),
        English | System => (
            "Knovum notifications are on",
            "Desktop notifications from Knovum will appear here.",
        ),
    }
}
