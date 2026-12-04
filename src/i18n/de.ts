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
    preview: "Vorschau",
    pauses: "Pausen",
    manage: "Verwalten",
    inbox: "Neu für dich",
    account: "Konto",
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
    nameLabel: "Name des Haushalts",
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
    noComments: "Noch keine Kommentare.",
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
    title: "Neu für dich",
    empty: "Nichts Neues.",
    roundStarted: "Eine neue Runde hat begonnen.",
    handoverReceived: (from: string, what: string) => `${from} hat dir ${what} übergeben.`,
    handoverRejected: (by: string, what: string) => `${by} hat ${what} zurückgewiesen.`,
    complaint: (by: string, what: string) => `${by} hat ${what} beanstandet.`,
    whatBlock: (block: string) => `den Block „${block}“`,
    whatItem: (item: string) => `„${item}“`,
    markRead: "Alle als gelesen markieren",
  },

  preview: {
    title: "Nächste Runde",
    expected: "Voraussichtlich – hängt davon ab, was in dieser Runde noch erledigt wird.",
    period: (from: string, to: string) => `${from} – ${to}`,
    paused: "Die nächste Runde ist pausiert.",
    pausedMembers: "Pausiert",
    noBlocks: "Keine Blöcke fällig.",
    notStarted: "Der Plan ist noch nicht gestartet.",
  },

  pauses: {
    title: "Pausen",
    intro: "Pausiert werden immer ganze künftige Runden. Pausierte bekommen keine Blöcke, können aber mithelfen.",
    upcoming: "Geplante Pausen",
    none: "Keine Pausen geplant.",
    whole: "Ganzer Haushalt",
    who: "Wer",
    fromRound: "Ab Runde",
    toRound: "Bis Runde",
    roundOption: (from: string, to: string) => `${from} – ${to}`,
    add: "Pause eintragen",
    remove: "Pause entfernen",
    range: (from: string, to: string) => `${from} – ${to}`,
    self: "Ich",
    notStarted: "Pausen kannst du eintragen, sobald der Plan gestartet ist.",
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
    startPlanTitle: "Der Plan ist noch nicht gestartet",
    startPlanSteps: "Richte die Blöcke ein, lade alle ein und starte dann den Plan.",
    startPlanInfo: (date: string) => `Die erste Runde beginnt am ${date}.`,
    startPlan: "Plan starten",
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
    renameBlock: "Block umbenennen",
    renameTask: "Aufgabe umbenennen",
    renameSubtask: "Unteraufgabe umbenennen",
    taskIn: (block: string) => `Aufgabe in „${block}“`,
    repeat: "Wiederholen",
    repeatPerSubtask: "je Unteraufgabe",
    intervalOption: (n: number) => (n === 1 ? "jede Runde" : `alle ${n} Runden`),
    intervalLong: (n: number) => (n === 1 ? "Jede Runde" : `Alle ${n} Runden`),
    intervalChip: (n: number) => (n === 1 ? "Jede Runde" : `Alle ${n}`),
    intervalShort: (n: number) => `alle ${n}`,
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
