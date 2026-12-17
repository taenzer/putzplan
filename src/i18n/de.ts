import type { ErrorCode } from "@/server/errors";

/**
 * All German UI strings in one place (SPEC §15). Keep components free of
 * hard-coded text so another language can be added later.
 */

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export const WEEKDAYS = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"] as const;

export const de = {
  app: {
    description: "Der Putzplan für euren Haushalt",
  },

  common: {
    save: "Speichern",
    cancel: "Abbrechen",
    back: "Zurück",
    delete: "Löschen",
    edit: "Bearbeiten",
    add: "Hinzufügen",
    remove: "Entfernen",
    confirm: "Bestätigen",
    optional: "optional",
    you: "du",
    nobody: "niemand",
    orphaned: "ohne Verantwortliche",
    formerMember: "Ehemaliges Mitglied",
    characters: (n: number, max: number) => `${n}/${max}`,
    done: "Fertig",
    close: "Schließen",
  },

  nav: {
    home: "Start",
    plan: "Plan",
    manage: "Verwalten",
    inbox: "Benachrichtigungen",
    account: "Konto",
    help: "Anleitung",
    switchHousehold: "Haushalt wechseln",
  },

  auth: {
    title: "Anmelden",
    intro: "Melde dich an, um deinen Putzplan zu sehen.",
    with: (provider: string) => `Weiter mit ${provider}`,
    emailLabel: "E-Mail-Adresse",
    emailButton: "Anmeldelink schicken",
    or: "oder",
    noProviders: "Es ist noch keine Anmeldemethode eingerichtet. Siehe README.",
    checkEmailTitle: "Schau in dein Postfach",
    checkEmailText: "Wir haben dir einen Anmeldelink geschickt. Er ist 24 Stunden gültig.",
    error: "Die Anmeldung hat nicht geklappt. Bitte versuche es noch einmal.",
    signOut: "Abmelden",
    /** Display name of the email magic-link provider. */
    emailProvider: "E-Mail",
    /** Magic-link sign-in email (plain-text and HTML version). */
    mail: {
      /** Subject line, also the heading of the HTML version. */
      title: (app: string) => `Anmeldung bei ${app}`,
      greeting: "Hallo!",
      intro: (app: string) => `Mit diesem Link meldest du dich bei ${app} an:`,
      buttonIntro: "Tippe auf den Button, um dich anzumelden.",
      button: "Jetzt anmelden",
      validity:
        "Der Link ist 24 Stunden gültig. Wenn du die Anmeldung nicht angefordert hast, kannst du diese E-Mail ignorieren.",
    },
  },

  start: {
    title: "Willkommen!",
    intro: "Lege einen Haushalt an – du wirst dort Admin und kannst deine Mitbewohner:innen einladen.",
    inviteHint: "Du wurdest eingeladen? Öffne einfach den Einladungslink, den du bekommen hast.",
    yourName: "Dein Name",
    yourNamePlaceholder: "So sehen dich die anderen",
    yourNameRequired: "Bitte gib deinen Namen ein.",
    nameLabel: "Name des Haushalts",
    nameRequired: "Bitte gib einen Namen für den Haushalt ein.",
    namePlaceholder: "z. B. WG Kastanienallee",
    create: "Haushalt anlegen",
  },

  invite: {
    title: (household: string) => `Einladung zu „${household}“`,
    intro: "Du wurdest eingeladen, diesem Haushalt beizutreten.",
    join: "Beitreten",
    loginFirst: "Melde dich an, um beizutreten.",
    invalid: "Dieser Einladungslink ist ungültig oder abgelaufen. Frag nach einem neuen Link.",
    joinNote: "Du bist ab der nächsten Runde in der Rotation und kannst sofort mithelfen.",
  },

  home: {
    myTasks: "Meine Aufgaben",
    others: "Die anderen",
    nothingForMe: "Diese Runde hast du keine Aufgaben. Du kannst aber bei den anderen mithelfen.",
    roundUntil: (date: string) => `Runde bis ${date}`,
    roundNumber: (n: number) => `Runde ${n}`,
    noRoundYet: "Noch keine Runde",
    planNotStarted: "Der Plan ist noch nicht gestartet.",
    planNotStartedAdmin: "Richte die Blöcke ein, lade alle ein und starte dann den Plan.",
    planStartsOn: (date: string) => `Die erste Runde beginnt am ${date}.`,
    householdPaused: (date: string) => `Der Haushalt ist pausiert. Weiter geht's am ${date}.`,
    youArePaused: "Du bist in dieser Runde pausiert. Mithelfen geht trotzdem.",
    progress: (done: number, total: number) => `${done}/${total}`,
    openBlock: "Details",
    taskFrom: (name: string) => `aus dem Block von ${name}`,
    blockHeldBy: (name: string) => `bei ${name}`,
    goToSetup: "Zur Einrichtung",
    roundTitle: (n: number, from: string, to: string) => `Runde ${n} (${from}–${to})`,
    /** Remaining time of the round when at least one day is left. */
    daysLeft: (days: number) => `${days} ${plural(days, "Tag", "Tage")}`,
    timeLeftLabel: (time: string) => `Restzeit der Runde: ${time}`,
    doneCount: (done: number, total: number) => `${done}/${total} erledigt`,
    progressLabel: (done: number, total: number, complained: number) =>
      `${done} von ${total} ${plural(total, "Aufgabe", "Aufgaben")} erledigt${complained ? `, ${complained} beanstandet` : ""}`,
    peersLabel: "Fortschritt der anderen",
    peerProgressLabel: (name: string, done: number, total: number) =>
      `${name}: ${done} von ${total} ${plural(total, "Aufgabe", "Aufgaben")} erledigt`,
    blockLabel: (name: string, done: number, total: number, complained: number) =>
      `${name}, ${done} von ${total} erledigt${complained ? `, ${complained} beanstandet` : ""}`,
    othersRow: (who: string, block: string) => `${who} · ${block}`,
    cheer: "Super!",
    handedOverBy: (name: string) => `von ${name} übergeben`,
    finaleTitle: "Alles erledigt!",
    finaleText: (n: number) => `Runde ${n} ist für dich geschafft. Bis zum Rundenende hast du frei.`,
    finaleClose: "Weiter",
  },

  notifications: {
    title: "Benachrichtigungen",
    count: (n: number) => `${n} ${plural(n, "neue Benachrichtigung", "neue Benachrichtigungen")}`,
    clearAll: "Alle entfernen",
    remove: "Löschen",
    swipeHint: "Zum Entfernen zur Seite wischen",
  },

  item: {
    check: "Abhaken",
    undo: "Zurücknehmen",
    doneBy: (name: string, time: string) => `erledigt von ${name}, ${time}`,
    doneAt: (time: string) => `erledigt ${time}`,
    responsible: (name: string) => `bei ${name}`,
    every: (n: number) => (n === 1 ? "" : `alle ${n} Runden`),
    handOver: "Übergeben",
    complain: "Beanstanden",
    reject: "Zurückweisen",
    doneByYou: "von dir erledigt",
    complained: "beanstandet",
    description: "Beschreibung",
    checkLabel: (name: string) => `${name}: abhaken`,
    undoLabel: (name: string) => `${name}: zurücknehmen`,
    complainLabel: (name: string, by: string) => `${name}, erledigt von ${by}: beanstanden`,
    hint: (streak: number, name: string, roundsAgo: number | null) =>
      `Du hast das die letzten ${streak} Male gemacht, ${name} ${
        roundsAgo === null ? "noch nie" : `zuletzt vor ${roundsAgo} ${plural(roundsAgo, "Runde", "Runden")}`
      }.`,
    hintAction: "Übertragen?",
    hintDismiss: "Ausblenden",
    hintReason: (streak: number, name: string, roundsAgo: number | null) =>
      `Ich habe das die letzten ${streak} Male gemacht, ${name} ${
        roundsAgo === null ? "noch nie" : `zuletzt vor ${roundsAgo} ${plural(roundsAgo, "Runde", "Runden")}`
      }.`,
  },

  block: {
    comments: "Kommentare",
    commentsOf: (block: string, n: number) => `Kommentare zu ${block}${n ? ` (${n})` : ""}`,
    noComments: "Noch keine Kommentare.",
    noCommentsYet: "Noch keine Kommentare zu diesem Block.",
    commentPlaceholder: "Kurzer Kommentar …",
    commentSend: "Senden",
    edited: "bearbeitet",
    readOnly: "Die Runde ist vorbei – Kommentare sind schreibgeschützt.",
    handOverBlock: "Ganzen Block übergeben",
    assigned: (name: string) => `zugeteilt: ${name}`,
    holder: (name: string) => `aktuell bei ${name}`,
  },

  handover: {
    title: "Übergeben",
    whatBlock: (block: string) => `Block „${block}“ mit allen offenen Aufgaben`,
    whatItem: (item: string) => `„${item}“ mit allen offenen Unteraufgaben`,
    whatLeaf: (item: string) => `„${item}“`,
    toLabel: "An",
    reasonLabel: "Begründung",
    reasonPlaceholder: "z. B. Bin am Wochenende nicht da",
    submit: "Übergeben",
    noTargets: "Gerade gibt es niemanden, an den du übergeben kannst.",
    done: (name: string) => `An ${name} übergeben.`,
    rejectDone: "Übergabe zurückgewiesen.",
    rejectTitle: "Übergabe zurückweisen",
    rejectReasonLabel: "Begründung (optional)",
    rejectSubmit: "Zurückweisen",
    rejectInfo: (from: string, reason: string) => `${from}: „${reason}“`,
  },

  complaint: {
    title: "Beanstanden",
    intro: (item: string, by: string) => `„${item}“ wurde von ${by} abgehakt. Mit einer Beanstandung ist es wieder offen.`,
    reasonLabel: "Begründung",
    reasonPlaceholder: "z. B. Der Herd ist noch fettig",
    submit: "Beanstanden",
  },

  recap: {
    title: "Recap der letzten Runde",
    paused: "Die letzte Runde war pausiert.",
    rate: "Quote",
    pausedMember: "pausiert",
    nothingResponsible: "–",
    doneForOthers: (n: number) => `${n}× für andere`,
    notDone: "Nicht erledigt",
    allDone: "Alles erledigt – stark!",
    takeovers: "Übernahmen",
    takeover: (by: string, forName: string) => `${by} für ${forName}`,
    handovers: "Übergaben",
    handover: (from: string, to: string) => `${from} → ${to}`,
    rejected: "zurückgewiesen",
    complaints: "Beanstandungen",
    complaint: (by: string) => `von ${by}`,
  },

  inbox: {
    title: "Benachrichtigungen",
    empty: "Nichts Neues.",
    roundStarted: "Eine neue Runde hat begonnen.",
    roundUpdated: "Die laufende Runde wurde an die neuen Blöcke und Aufgaben angepasst.",
    handoverReceived: (from: string, what: string) => `${from} hat dir ${what} übergeben.`,
    handoverRejected: (by: string, what: string) => `${by} hat ${what} zurückgewiesen.`,
    complaint: (by: string, what: string) => `${by} hat ${what} beanstandet.`,
    whatBlock: (block: string) => `den Block „${block}“`,
    whatItem: (item: string) => `„${item}“`,
    markRead: "Alle als gelesen markieren",
  },

  plan: {
    title: "Plan",
    notStarted: "Der Plan ist noch nicht gestartet.",
    notStartedAdmin: "Richte die Blöcke ein, lade alle ein und starte dann den Plan.",
    goToSetup: "Zur Einrichtung",
    expected:
      "Künftige Runden sind voraussichtlich: Was fällig ist, hängt davon ab, was bis dahin erledigt wird. Pausen und Änderungen verschieben die Verteilung.",
    round: (n: number) => `Runde ${n}`,
    pausedRound: "Pause",
    period: (from: string, to: string) => `${from} – ${to}`,
    current: "aktuell",
    you: "Du",
    free: "frei",
    freeLong: "In dieser Runde frei.",
    freePast: "War in dieser Runde frei.",
    memberPaused: "pausiert",
    memberPausedLong: "Pausiert in dieser Runde – mithelfen geht trotzdem.",
    memberPausedPast: "Hat in dieser Runde pausiert.",
    pause: "Pause",
    from: "von",
    to: "bis",
    roundPausedNote: (household: boolean) => (household ? "ganzer Haushalt" : "alle pausiert"),
    whoPauses: "Wer pausiert?",
    notYet: "ab nächster Runde",
    notYetShort: "–",
    progress: (done: number, total: number) => `${done}/${total}`,
    blockState: (name: string, done: number, total: number) =>
      done >= total ? `${name} erledigt` : `${name}: ${done} von ${total} erledigt`,
    cellLabel: (who: string, round: string, what: string) => `${who}, ${round}: ${what}`,
    others: "Andere",
    formerMember: (name: string) => `${name} (nicht mehr dabei)`,
    pullForPast: "Ziehen für frühere Runden",
    releaseForPast: "Loslassen für frühere Runden",
    showPast: "Frühere Runden anzeigen",
    loadingPast: "Frühere Runden werden geladen …",
    loadingUpcoming: "Weitere Runden werden geladen …",
    loadFailed: "Konnte nicht geladen werden.",
    retry: "Erneut versuchen",
    endOfPlan: "Weiter im Voraus wird nicht geplant.",
    pauseSwitch: "In dieser Runde pausieren",
    pauseSwitchNote: "Keine Blöcke und keine Übergaben – mithelfen geht trotzdem.",
    pauseSwitchHousehold: "Der ganze Haushalt pausiert in dieser Runde.",
    roundSwitch: "Ganze Runde pausieren",
    roundSwitchNote: "Die Runde fällt für alle aus und zählt nicht für die Rotation.",
  },

  members: {
    admin: "Admin",
    you: "(du)",
    invite: "Einladungslink",
    inviteIntro: "Teile diesen Link z. B. im WG-Chat. Er ist mehrfach nutzbar.",
    inviteValidUntil: (date: string) => `Gültig bis ${date}`,
    copy: "Kopieren",
    copied: "Kopiert!",
    regenerate: "Neuen Link erzeugen",
    regenerateInfo: "Der alte Link wird damit ungültig.",
    makeAdmin: "Zum Admin machen",
    remove: "Entfernen",
    removeConfirm: "Wirklich entfernen? Offene Aufgaben werden herrenlos.",
    leave: "Haushalt verlassen",
    leaveConfirm: "Wirklich verlassen? Deine offenen Aufgaben werden herrenlos.",
    adminCannotLeave: "Als Admin musst du die Rolle zuerst übertragen, bevor du den Haushalt verlassen kannst.",
  },

  manage: {
    title: "Haushalt verwalten",
    tabs: {
      blocks: "Blöcke",
      members: "Mitglieder",
      settings: "Einstellungen",
    },
    readOnly: "Nur der Admin kann Blöcke, Mitglieder und Einstellungen ändern.",
    pendingInfo: (date: string) => `Änderungen gelten ab der nächsten Runde (${date}).`,
    pendingInfoNotStarted: "Änderungen gelten ab der ersten Runde.",
    applyNowTitle: "Änderungen sofort übernehmen?",
    applyNowHint: "Du hast Blöcke oder Aufgaben geändert. Sie gelten sonst erst ab der nächsten Runde.",
    applyNow: "Jetzt übernehmen",
    applyNowBody:
      "Blöcke und Aufgaben gelten dann schon für die laufende Runde. Erledigtes bleibt erhalten, offene Aufgaben, die wegfallen, verschwinden. Neue Blöcke verteilt die App. Einstellungen gelten weiter ab der nächsten Runde.",
    startPlanTitle: "Der Plan ist noch nicht gestartet",
    startPlanSteps: "Richte die Blöcke ein, lade alle ein und starte dann den Plan.",
    startPlan: "Plan starten",
    startSheetTitle: "Plan starten",
    startWhen: "Erste Runde beginnt",
    startNext: "Nächster Starttag",
    startRunningSince: (days: number) =>
      days === 0 ? "Läuft seit heute" : days === 1 ? "Läuft seit gestern" : `Läuft seit ${days} Tagen`,
    startBlocks: "Blöcke der ersten Runde",
    startAuto: "Automatisch",
    startManual: "Selbst verteilen",
    startNoBlocks: "Noch keine Blöcke mit Aufgaben. Leg zuerst Blöcke und Aufgaben an.",
    startBlockFor: (block: string) => `Wer übernimmt „${block}“?`,
    inviteMembers: "Mitglieder einladen",
    planStarted: (date: string) => `Plan gestartet am ${date}.`,
  },

  config: {
    pending: "ab nächster Runde",
    empty: "Noch keine Blöcke. Leg über + den ersten an.",
    emptyReadOnly: "Noch keine Blöcke.",
    noTasks: "Noch keine Aufgaben.",
    gestureHint: "Gedrückt halten und ziehen zum Sortieren, nach links wischen zum Löschen.",
    newMenu: "Neu anlegen",
    closeMenu: "Menü schließen",
    newBlock: "Neuer Block",
    newTask: "Neue Aufgabe",
    createBlock: "Block anlegen",
    createTask: "Aufgabe hinzufügen",
    addTask: "Aufgabe",
    addTaskTo: (block: string) => `Aufgabe zu „${block}“ hinzufügen`,
    blockLabel: "Block",
    blockName: "Name des Blocks",
    blockPlaceholder: "z. B. Bad",
    taskName: "Name der Aufgabe",
    subtaskName: "Name der Unteraufgabe",
    taskPlaceholder: "z. B. Spiegel putzen",
    description: "Beschreibung",
    descriptionPlaceholder: "Beschreibung (optional), z. B. womit oder worauf achten",
    descriptionCount: (length: number, max: number) => `${length}/${max}`,
    renameBlock: "Block umbenennen",
    renameTask: "Aufgabe umbenennen",
    renameSubtask: "Unteraufgabe umbenennen",
    taskIn: (block: string) => `Aufgabe in „${block}“`,
    repeat: "Wiederholen",
    intervalOption: (n: number) => (n === 1 ? "jede Runde" : `alle ${n} Runden`),
    intervalLong: (n: number) => (n === 1 ? "Jede Runde" : `Alle ${n} Runden`),
    intervalChip: (n: number) => (n === 1 ? "Jede Runde" : `Alle ${n}`),
    subtasks: "Unteraufgaben",
    subtaskCount: (n: number) => `${n} ${plural(n, "Unteraufgabe", "Unteraufgaben")}`,
    newSubtask: "Unteraufgabe hinzufügen",
    subtaskPlaceholder: "Neue Unteraufgabe",
    firstSubHint: "Mit Unteraufgaben gilt das Intervall je Unteraufgabe.",
    deleteBlockTitle: (name: string) => `Block „${name}“ löschen?`,
    deleteBlockBody: (tasks: number) =>
      tasks === 0
        ? "Der Block ist leer."
        : `Der Block und ${tasks === 1 ? "seine Aufgabe" : `seine ${tasks} Aufgaben`} werden ab der nächsten Runde nicht mehr eingeplant. Vergangene Runden bleiben in der Historie.`,
    deleteTaskTitle: (name: string) => `„${name}“ löschen?`,
    deleteTaskBody: (subtasks: number) =>
      subtasks === 0
        ? "Die Aufgabe wird ab der nächsten Runde nicht mehr eingeplant."
        : `Die Aufgabe und ${subtasks === 1 ? "ihre Unteraufgabe" : `ihre ${subtasks} Unteraufgaben`} werden ab der nächsten Runde nicht mehr eingeplant.`,
    deleteSubtaskBody: "Die Unteraufgabe wird ab der nächsten Runde nicht mehr eingeplant.",
    blockAdded: (name: string) => `Block „${name}“ angelegt`,
    taskAdded: (name: string) => `„${name}“ hinzugefügt`,
    blockDeleted: (name: string) => `Block „${name}“ gelöscht`,
    taskDeleted: (name: string) => `„${name}“ gelöscht`,
  },

  settings: {
    name: "Name des Haushalts",
    roundLength: "Rundenlänge",
    roundLengthOption: (n: number) => `${n} ${plural(n, "Woche", "Wochen")}`,
    startWeekday: "Starttag",
    timezone: "Zeitzone",
    fairnessThreshold: "Fairness-Hinweis ab",
    fairnessThresholdOption: (n: number) => `${n} ${plural(n, "Mal", "Malen")} in Folge`,
    saved: "Gespeichert.",
  },

  account: {
    title: "Konto",
    displayName: "Anzeigename",
    households: "Deine Haushalte",
    newHousehold: "Weiteren Haushalt anlegen",
    deleteAccount: "Konto löschen",
    deleteConfirm: "Konto wirklich löschen? Deine Historie bleibt anonymisiert erhalten.",
    deleteInfo: "Deine Historie bleibt anonymisiert („Ehemaliges Mitglied“) erhalten.",
    version: (version: string) => `Version ${version}`,
  },

  help: {
    title: "Anleitung",
    intro:
      "Hier siehst du in ein paar Minuten, wie der Putzplan funktioniert. Die Bilder zeigen eine Beispiel-WG mit Kim, Anna, Ben und Clara.",
    contents: "Inhalt",
    sections: [
      {
        id: "idee",
        title: "Die Idee",
        paragraphs: [
          "Alles, was im Haushalt zu tun ist, steckt in Blöcken wie „Küche“ oder „Bad“. Jeder Block besteht aus Aufgaben, manche davon haben noch Unteraufgaben.",
          "Der Plan läuft in Runden, zum Beispiel jede Woche. Zu Beginn jeder Runde verteilt die App die Blöcke reihum: Jede Person bekommt etwa gleich viele, und einen Block bekommt, wer ihn am längsten nicht hatte.",
          "Was am Ende einer Runde nicht abgehakt ist, verfällt. Es wird nichts in die nächste Runde mitgenommen.",
        ],
        tips: [
          "Manche Aufgaben sind nur alle paar Runden dran, zum Beispiel „Kühlschrank auswischen“ alle vier Wochen. Dann tauchen sie auch nur dann auf.",
        ],
        shots: [],
      },
      {
        id: "start",
        title: "Die Startseite",
        paragraphs: [
          "Auf der Startseite findest du alles für die laufende Runde: oben deinen Fortschritt und die Restzeit, darunter neue Benachrichtigungen, dann deine eigenen Aufgaben und ganz unten die Blöcke der anderen.",
        ],
        tips: [],
        shots: [{ name: "start", alt: "Die Startseite mit Fortschritt, Benachrichtigungen, eigenen Blöcken und den Blöcken der anderen" }],
      },
      {
        id: "fortschritt",
        title: "Fortschritt und Restzeit",
        paragraphs: [
          "Der große Balken zeigt, wie viele deiner Aufgaben schon erledigt sind. Gelb bedeutet: Jemand hat eine deiner Aufgaben beanstandet, sie ist wieder offen.",
          "Die dünnen Linien darunter sind die anderen, jede mit ihrer Initiale. Wer alles geschafft hat, ist grün und steht an der Ziellinie rechts.",
          "Oben rechts steht, wie lange die Runde noch läuft. Grün heißt: Es ist noch Zeit. Orange: weniger als drei Tage. Rot: Der letzte Tag läuft, dann zählt die Uhr die Stunden herunter.",
        ],
        tips: [],
        shots: [{ name: "progress", alt: "Fortschrittsbalken mit den Linien der anderen und der Ziellinie" }],
      },
      {
        id: "abhaken",
        title: "Aufgaben abhaken",
        paragraphs: [
          "Tipp auf einen Block, um ihn aufzuklappen. Tipp dann auf eine Aufgabe, um sie abzuhaken. Hast du dich vertippt, tipp einfach noch einmal: Dann ist sie wieder offen.",
          "Hat eine Aufgabe Unteraufgaben, hakst du diese einzeln ab. Die Aufgabe ist fertig, wenn alle Unteraufgaben erledigt sind.",
        ],
        tips: [
          "Hinter dem ⓘ steht eine kurze Beschreibung, zum Beispiel womit man putzt.",
          "Ein Kreis mit einem Buchstaben heißt: Jemand anderes hat das für dich erledigt.",
          "Sind alle Aufgaben eines Blocks erledigt, gibt es ein kleines „Super!“, und wenn du alles geschafft hast, eine Überraschung.",
        ],
        shots: [{ name: "card", alt: "Ein aufgeklappter Block mit offenen, erledigten und beanstandeten Aufgaben" }],
      },
      {
        id: "mithelfen",
        title: "Bei anderen mithelfen",
        paragraphs: [
          "Unter „Die anderen“ siehst du alle übrigen Blöcke. Klapp einen auf und hak ab, was du für jemand anderen erledigt hast. Das geht ohne Rückfrage, und die Person sieht, dass du es warst.",
        ],
        tips: ["Deine eigenen Häkchen kannst du bis zum Ende der Runde wieder zurücknehmen."],
        shots: [{ name: "others", alt: "Die Blöcke der anderen, einer davon aufgeklappt" }],
      },
      {
        id: "beanstanden",
        title: "Beanstanden",
        paragraphs: [
          "Wurde etwas abgehakt, ist aber nicht richtig sauber? Tipp auf die erledigte Aufgabe einer anderen Person und schreib kurz, was fehlt. Die Aufgabe ist dann wieder offen, und die verantwortliche Person bekommt eine Benachrichtigung.",
        ],
        tips: ["Ohne Begründung geht es nicht, damit klar ist, was noch zu tun ist."],
        shots: [{ name: "complaint", alt: "Das Fenster zum Beanstanden mit einem Feld für die Begründung" }],
      },
      {
        id: "uebergeben",
        title: "Übergeben und Zurückweisen",
        paragraphs: [
          "Du schaffst etwas nicht? Halte die Aufgabe gedrückt (am Computer: Rechtsklick), wähl eine Person aus und schreib kurz, warum. Hältst du den Kopf eines Blocks gedrückt, übergibst du den ganzen Block.",
          "Wer etwas übergeben bekommt, sieht es oben im Block und kann es mit „Zurückweisen“ ablehnen. Dann geht es zurück.",
        ],
        tips: [
          "Übergeben kann nur, wer gerade verantwortlich ist, und nur an jemanden, der in dieser Runde nicht pausiert.",
        ],
        shots: [{ name: "handover", alt: "Das Fenster zum Übergeben mit der Auswahl der Person und einer Begründung" }],
      },
      {
        id: "fairness",
        title: "Fairness-Hinweis",
        paragraphs: [
          "Hast du eine Aufgabe mehrmals hintereinander gemacht, schlägt dir die App vor, sie an jemanden abzugeben, der sie lange nicht hatte. Mit „Übertragen?“ öffnet sich die Übergabe schon ausgefüllt, mit „Ausblenden“ verschwindet der Hinweis für diese Runde.",
        ],
        tips: ["Den Hinweis siehst du im Bild bei „Aufgaben abhaken“ oben."],
        shots: [],
      },
      {
        id: "kommentare",
        title: "Kommentare",
        paragraphs: [
          "Jeder Block hat pro Runde einen eigenen kleinen Chat. Tipp auf die Sprechblase am Block, um zu lesen oder zu schreiben, zum Beispiel „Der neue Reiniger steht im Regal“.",
        ],
        tips: ["Deine eigenen Kommentare kannst du bis zum Ende der Runde bearbeiten oder löschen."],
        shots: [{ name: "comments", alt: "Die Kommentare zu einem Block" }],
      },
      {
        id: "benachrichtigungen",
        title: "Benachrichtigungen",
        paragraphs: [
          "Wenn dir jemand etwas übergibt, eine Übergabe zurückweist, etwas beanstandet oder eine neue Runde beginnt, steht das oben auf der Startseite.",
          "Tipp auf eine Benachrichtigung, um direkt zum passenden Block zu springen. Wisch sie zur Seite, um sie zu entfernen.",
        ],
        tips: [],
        shots: [{ name: "notifications", alt: "Zwei Benachrichtigungen: eine Übergabe und eine Beanstandung" }],
      },
      {
        id: "plan",
        title: "Der Plan",
        paragraphs: [
          "Unter „Plan“ siehst du, wer wann was macht: eine Zeile pro Runde, eine Spalte pro Person, du ganz links. Oben steht die laufende Runde, darunter die nächsten.",
          "Die kommenden Runden sind eine Vorschau. Was wirklich dran ist, hängt davon ab, was bis dahin erledigt wird.",
        ],
        tips: [
          "Zieh ganz oben weiter nach unten (am Computer: nach oben scrollen), um vergangene Runden zu sehen und was dort erledigt wurde.",
        ],
        shots: [{ name: "plan", alt: "Der Plan mit Runden als Zeilen und Personen als Spalten" }],
      },
      {
        id: "pausieren",
        title: "Pausieren",
        paragraphs: [
          "Du bist im Urlaub? Tipp im Plan auf deine Zelle in einer kommenden Runde und schalte „In dieser Runde pausieren“ ein. Du bekommst dann in dieser Runde keine Blöcke, kannst aber trotzdem mithelfen.",
        ],
        tips: [
          "Für spontane Ausfälle in der laufenden Runde: Übergib deine Aufgaben.",
          "Die Admin-Person kann auch andere oder den ganzen Haushalt pausieren.",
        ],
        shots: [{ name: "plan-sheet", alt: "Die Details einer kommenden Runde mit dem Schalter zum Pausieren" }],
      },
      {
        id: "verwalten",
        title: "Blöcke und Aufgaben verwalten",
        paragraphs: [
          "Unter „Verwalten“ sehen alle, welche Blöcke und Aufgaben es gibt. Ändern kann sie nur die Admin-Person.",
          "Tipp auf eine Aufgabe, um Name, Beschreibung, Wiederholung und Unteraufgaben zu bearbeiten. Mit dem Plus unten rechts legst du neue Blöcke und Aufgaben an.",
          "Änderungen gelten ab der nächsten Runde. Sollen sie sofort gelten, tipp auf „Jetzt übernehmen“.",
        ],
        tips: [
          "Gedrückt halten und ziehen sortiert um, nach links wischen löscht, der Stift benennt um.",
          "Unter „Einstellungen“ legt die Admin-Person fest, wie lang eine Runde ist und an welchem Wochentag sie beginnt.",
        ],
        shots: [
          { name: "manage", alt: "Die Liste der Blöcke und Aufgaben unter „Verwalten“" },
          { name: "task-sheet", alt: "Eine Aufgabe bearbeiten: Beschreibung, Wiederholung und Unteraufgaben" },
        ],
      },
      {
        id: "mitglieder",
        title: "Mitglieder einladen",
        paragraphs: [
          "Unter „Verwalten“ → „Mitglieder“ steht der Einladungslink. Schick ihn zum Beispiel in den WG-Chat. Wer ihn öffnet und sich anmeldet, ist dabei.",
          "Neue Mitglieder bekommen ab der nächsten Runde Blöcke, mithelfen können sie sofort.",
        ],
        tips: [
          "Der Link gilt sieben Tage und kann von mehreren Leuten benutzt werden. „Neuen Link erzeugen“ macht den alten ungültig.",
          "Die Admin-Rolle kann an jemand anderen weitergegeben werden.",
        ],
        shots: [{ name: "members", alt: "Die Mitgliederliste mit dem Einladungslink" }],
      },
      {
        id: "konto",
        title: "Konto und mehrere Haushalte",
        paragraphs: [
          "Oben rechts über das Personen-Symbol kommst du zu deinem Konto. Dort änderst du deinen Namen, legst einen weiteren Haushalt an oder meldest dich ab.",
          "Bist du in mehreren Haushalten, wechselst du über die beiden Pfeile neben dem Haushaltsnamen.",
        ],
        tips: [
          "Auf dem Handy kannst du die App über das Browser-Menü mit „Zum Startbildschirm hinzufügen“ wie eine normale App öffnen.",
        ],
        shots: [],
      },
    ],
  },

  errors: {
    not_member: "Du bist kein Mitglied dieses Haushalts.",
    not_admin: "Das darf nur der Admin.",
    not_found: "Nicht gefunden.",
    invalid_input: "Bitte überprüfe deine Eingabe.",
    round_not_active: "Diese Runde ist schon vorbei.",
    not_responsible: "Dafür bist du gerade nicht verantwortlich.",
    nothing_open: "Hier ist nichts mehr offen.",
    not_leaf: "Diese Aufgabe wird über ihre Unteraufgaben erledigt.",
    already_completed: "Schon erledigt.",
    not_completed: "Das ist noch nicht erledigt.",
    not_own_check: "Du kannst nur deine eigenen Haken zurücknehmen.",
    own_check: "Deinen eigenen Haken kannst du zurücknehmen statt ihn zu beanstanden.",
    invalid_target: "An diese Person geht das gerade nicht.",
    already_rejected: "Diese Übergabe wurde schon zurückgewiesen.",
    not_recipient: "Diese Übergabe ging nicht an dich.",
    invite_invalid: "Dieser Einladungslink ist ungültig oder abgelaufen.",
    admin_cannot_leave: "Als Admin musst du die Rolle zuerst übertragen.",
    cannot_remove_self: "Du kannst dich nicht selbst entfernen.",
    plan_already_started: "Der Plan läuft bereits.",
    pause_in_past: "Pausen gehen nur für künftige Runden.",
    not_author: "Das ist nicht dein Kommentar.",
    unknown: "Da ist etwas schiefgelaufen. Bitte versuch es noch einmal.",
  } satisfies Record<ErrorCode | "unknown", string>,
};

export type Messages = typeof de;
