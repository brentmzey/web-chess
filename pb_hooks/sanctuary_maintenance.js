/// <reference path="../pb_data/types.d.ts" />

/**
 * Sanctuary Arcade & Basilica Chess: shared PocketHost maintenance library.
 *
 * Loaded with `require(`${__hooks}/sanctuary_maintenance.js`)` from inside each hook handler, because
 * PocketBase runs every handler in its own isolated scope. Every threshold is DB-driven through
 * `tbl_cfg_system_controls`, with the defaults below used only when a control is missing or inactive.
 *
 * Lifecycle of a game record:
 *   live table/session --(idle >= stale days)--> tbl_archived_<game>_snapshots
 *   archive --(older than rotation days, or past the row cap)--> *_history
 *   *_history --(older than retention days, unless bln_do_not_delete)--> purged
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const BATCH_SIZE = 200;
const ARCADE_CODE_PATTERN = /^[A-Z0-9]{2,10}-[A-Z0-9]{3,16}$/;

const POLICY_DEFAULTS = {
    "system.stale_session_days": 3,
    "system.stale_session_no_moves_days": 5,
    "system.archive_rotation_days": 30,
    "system.archive_max_rows": 5000,
    "system.history_retention_days": 365,
    "system.guest_player_retention_days": 30,
    "chat.rate_limit_ms": 1000
};

/** Canonical chess game modes & competitive timer presets aligned with `src/constants/gameEnums.ts`. */
const CHESS_GAME_MODES = ["pass-and-play", "minimax", "micro-neural", "gemini-nano", "live"];

const CHESS_TIMER_PRESETS_MS = {
    "none": { initialMs: 0, incrementMs: 0 },
    "bullet_1_0": { initialMs: 60000, incrementMs: 0 },
    "bullet_2_1": { initialMs: 120000, incrementMs: 1000 },
    "blitz_3_0": { initialMs: 180000, incrementMs: 0 },
    "blitz_3_2": { initialMs: 180000, incrementMs: 2000 },
    "blitz_5_0": { initialMs: 300000, incrementMs: 0 },
    "blitz_5_3": { initialMs: 300000, incrementMs: 3000 },
    "rapid_10_0": { initialMs: 600000, incrementMs: 0 },
    "rapid_15_10": { initialMs: 900000, incrementMs: 10000 },
    "classical_30_0": { initialMs: 1800000, incrementMs: 0 }
};

/**
 * Session tables swept for stale games, with the archive each one is snapshotted into.
 *
 * `movesField`, when present, names the numeric field that tells a session with real moves/events
 * on it (`movesField > 0`, swept after `staleDays`) apart from one nobody ever actually played
 * (`movesField <= 0`, given the longer `noMovesDays` grace period). Families with no such field
 * (the legacy per-game session tables, currently unused in favor of the arcade-table system) keep
 * the single `staleDays` cutoff for every row, same as before this distinction existed.
 */
const SESSION_FAMILIES = [
    { sessions: "game_sessions", archive: "tbl_archived_game_snapshots", kind: "chess", movesField: "ply" },
    { sessions: "tbl_bjk_sessions", archive: "tbl_archived_bjk_snapshots", kind: "session" },
    { sessions: "tbl_res_sessions", archive: "tbl_archived_res_snapshots", kind: "session" },
    { sessions: "tbl_uno_sessions", archive: "tbl_archived_uno_snapshots", kind: "session" },
    { sessions: "tbl_p10_sessions", archive: "tbl_archived_p10_snapshots", kind: "session" },
    { sessions: "tbl_pok_sessions", archive: "tbl_archived_pok_snapshots", kind: "session" },
    { sessions: "tbl_skp_sessions", archive: "tbl_archived_skp_snapshots", kind: "session" },
    { sessions: "tbl_set_sessions", archive: "tbl_archived_set_snapshots", kind: "session" },
    { sessions: "tbl_sol_sessions", archive: "tbl_archived_sol_snapshots", kind: "session" },
    { sessions: "tbl_bar_sessions", archive: "tbl_archived_bar_snapshots", kind: "session" },
    { sessions: "tbl_mahj_sessions", archive: "tbl_archived_mahj_snapshots", kind: "session" },
    { sessions: "tbl_chk_sessions", archive: "tbl_archived_chk_snapshots", kind: "session" },
    { sessions: "tbl_lcr_sessions", archive: "tbl_archived_lcr_snapshots", kind: "session" },
    { sessions: "tbl_arcade_tables", archive: "tbl_archived_arcade_snapshots", kind: "arcade_table", movesField: "int_event_count" }
];

/** Archive and audit tables that rotate into a matching `*_history` table. */
const ROTATING_TABLES = [
    "tbl_audit_cleanup_logs",
    "tbl_archived_game_snapshots",
    "tbl_archived_bjk_snapshots",
    "tbl_archived_res_snapshots",
    "tbl_archived_uno_snapshots",
    "tbl_archived_p10_snapshots",
    "tbl_archived_pok_snapshots",
    "tbl_archived_skp_snapshots",
    "tbl_archived_set_snapshots",
    "tbl_archived_sol_snapshots",
    "tbl_archived_bar_snapshots",
    "tbl_archived_mahj_snapshots",
    "tbl_archived_chk_snapshots",
    "tbl_archived_lcr_snapshots",
    "tbl_archived_arcade_snapshots"
];

const SYSTEM_FIELDS = ["id", "created", "updated"];

function toPbDate(epochMs) {
    return new Date(epochMs).toISOString().replace("T", " ");
}

function findCollection(app, name) {
    try {
        return app.findCollectionByNameOrId(name);
    } catch (_err) {
        return null;
    }
}

function hasField(collection, fieldName) {
    return Boolean(collection && collection.fields && collection.fields.getByName(fieldName));
}

/** Reads one numeric control from tbl_cfg_system_controls, falling back to the default. */
function readNumberControl(app, key) {
    try {
        const rec = app.findFirstRecordByFilter(
            "tbl_cfg_system_controls",
            "txt_config_key = {:key} && bln_is_active = true",
            { key: key }
        );
        const value = rec.getFloat("dec_val_number");
        return value > 0 ? value : POLICY_DEFAULTS[key];
    } catch (_err) {
        return POLICY_DEFAULTS[key];
    }
}

function loadPolicy(app) {
    return {
        staleDays: readNumberControl(app, "system.stale_session_days"),
        noMovesDays: readNumberControl(app, "system.stale_session_no_moves_days"),
        rotationDays: readNumberControl(app, "system.archive_rotation_days"),
        maxArchiveRows: readNumberControl(app, "system.archive_max_rows"),
        historyRetentionDays: readNumberControl(app, "system.history_retention_days"),
        guestPlayerDays: readNumberControl(app, "system.guest_player_retention_days")
    };
}

/** Copies every same-named field from `source` into a new record of `targetName`. */
function copyRecord(app, targetName, source, overrides) {
    const collection = app.findCollectionByNameOrId(targetName);
    const record = new Record(collection);
    collection.fields.fieldNames()
        .filter(name => SYSTEM_FIELDS.indexOf(name) < 0)
        .forEach(name => {
            const value = source.get(name);
            if (value !== undefined && value !== null) {
                record.set(name, value);
            }
        });
    Object.keys(overrides || {}).forEach(key => record.set(key, overrides[key]));
    app.save(record);
    return record;
}

function parseJsonField(record, fieldName) {
    try {
        return JSON.parse(record.getString(fieldName) || "null");
    } catch (_err) {
        return null;
    }
}

/** Builds the archive row for one stale session, shaped for its archive table. */
function snapshotFields(family, rec) {
    const code = rec.getString("session_code");
    const base = {
        txt_session_code: code,
        bln_do_not_delete: rec.getBool("do_not_delete"),
        txt_pruned_reason: "stale_inactivity"
    };
    if (family.kind === "chess") {
        return Object.assign(base, {
            txt_final_fen: rec.getString("fen"),
            txt_white_player: rec.getString("white_player_name"),
            txt_black_player: rec.getString("black_player_name"),
            txt_winner: rec.getString("winner"),
            txt_status: rec.getString("status"),
            int_total_plies: rec.getInt("ply"),
            txt_pgn: rec.getString("last_move_san"),
            txt_mode: rec.getString("mode"),
            txt_timer_rule: rec.getString("timer_rule"),
            json_snapshot_payload: {
                session: {
                    id: rec.id,
                    session_code: code,
                    fen: rec.getString("fen"),
                    mode: rec.getString("mode"),
                    theme: rec.getString("theme"),
                    timer_rule: rec.getString("timer_rule"),
                    white_time_ms: Math.floor(rec.getFloat("white_time_ms")),
                    black_time_ms: Math.floor(rec.getFloat("black_time_ms")),
                    turn_started_at_ms: Math.floor(rec.getFloat("turn_started_at_ms")),
                    status: rec.getString("status"),
                    ply: rec.getInt("ply"),
                    winner: rec.getString("winner"),
                    termination_reason: rec.getString("termination_reason")
                }
            }
        });
    }
    if (family.kind === "arcade_table") {
        return Object.assign(base, {
            txt_game_key: rec.getString("game_key"),
            int_event_count: rec.getInt("int_event_count"),
            json_snapshot_payload: {
                sessionCode: code,
                status: rec.getString("status"),
                hostParticipantId: rec.getString("host_participant_id"),
                lastSnapshot: parseJsonField(rec, "json_last_snapshot")
            }
        });
    }
    return Object.assign(base, {
        json_snapshot_payload: { sessionId: rec.id, sessionCode: code, status: rec.getString("status") }
    });
}

/**
 * Archives and deletes stale sessions of one family. Each session is snapshotted and deleted in
 * one transaction, so a failure never loses a game without its archive (child rows cascade).
 */
/**
 * Archives then deletes every record a filter+params pair matches, one transaction per record (so
 * one failure never loses a game without its archive; child rows cascade with the delete).
 */
function sweepBatch(app, family, archive, filter, params, report) {
    const stale = app.findRecordsByFilter(family.sessions, filter, "updated", BATCH_SIZE, 0, params);
    stale.forEach(rec => {
        try {
            app.runInTransaction(txApp => {
                if (archive) {
                    const snapshot = new Record(archive);
                    const fields = snapshotFields(family, rec);
                    Object.keys(fields)
                        .filter(key => hasField(archive, key))
                        .forEach(key => snapshot.set(key, fields[key]));
                    txApp.save(snapshot);
                }
                txApp.delete(rec);
            });
            report.prunedCodes.push(rec.getString("session_code"));
        } catch (err) {
            report.errors.push(`${family.sessions}/${rec.id}: ${err}`);
        }
    });
}

/**
 * Sweeps one session family for stale rows. A family with a `movesField` (chess's `ply`, the
 * arcade table's `int_event_count`) gets two passes: rows with at least one move/event are swept
 * at the normal `cutoffs.active` age, rows with zero (nobody ever actually played) get the longer,
 * more forgiving `cutoffs.idle` age instead. A family with no such field keeps the single
 * `cutoffs.active` cutoff for every row, exactly like before this distinction existed.
 */
function sweepStaleSessions(app, family, cutoffs, report) {
    if (!findCollection(app, family.sessions)) return;
    const archive = findCollection(app, family.archive);

    if (family.movesField) {
        sweepBatch(app, family, archive,
            `${family.movesField} > 0 && updated < {:cutoff} && do_not_delete != true`,
            { cutoff: cutoffs.active }, report);
        sweepBatch(app, family, archive,
            `${family.movesField} <= 0 && updated < {:cutoff} && do_not_delete != true`,
            { cutoff: cutoffs.idle }, report);
    } else {
        sweepBatch(app, family, archive,
            "updated < {:cutoff} && do_not_delete != true",
            { cutoff: cutoffs.active }, report);
    }
}

/** Deletes legacy arcade events that were never linked to a table and have gone idle. */
function pruneOrphanArcadeEvents(app, cutoff, report) {
    if (!findCollection(app, "tbl_arcade_events")) return;
    const orphans = app.findRecordsByFilter(
        "tbl_arcade_events",
        "table = '' && updated < {:cutoff} && do_not_delete != true",
        "updated",
        BATCH_SIZE * 5,
        0,
        { cutoff: cutoff }
    );
    orphans.forEach(evt => app.delete(evt));
    report.orphanEvents += orphans.length;
}

/**
 * Removes guest arcade players created before the retention cutoff who have no remaining live table
 * events (those are pruned with their tables). Their private seat records cascade with them, and a
 * returning browser whose stored sign-in no longer works simply registers a new guest.
 */
function pruneIdleArcadePlayers(app, cutoff, report) {
    if (!findCollection(app, "tbl_arcade_players")) return;
    const candidates = app.findRecordsByFilter(
        "tbl_arcade_players",
        "created < {:cutoff}",
        "created",
        BATCH_SIZE,
        0,
        { cutoff: cutoff }
    );
    candidates.forEach(player => {
        try {
            const active = app.findRecordsByFilter(
                "tbl_arcade_events",
                "participant_id = {:id}",
                "created",
                1,
                0,
                { id: player.id }
            );
            if (active.length > 0) return;
            app.delete(player);
            report.prunedPlayers += 1;
        } catch (err) {
            report.errors.push(`tbl_arcade_players/${player.id}: ${err}`);
        }
    });
}

function moveToHistory(app, source, history, records, report) {
    records.forEach(rec => {
        try {
            app.runInTransaction(txApp => {
                copyRecord(txApp, history, rec, {});
                txApp.delete(rec);
            });
            report.archivedRows += 1;
        } catch (err) {
            report.errors.push(`${source}->${history}/${rec.id}: ${err}`);
        }
    });
}

/**
 * Rotates one archive/audit table into its *_history twin by age and by row cap, then purges
 * *_history rows past retention (rows flagged bln_do_not_delete are always kept).
 */
function rotateTable(app, source, policy, now, report) {
    const history = `${source}_history`;
    const historyCollection = findCollection(app, history);
    if (!findCollection(app, source) || !historyCollection) return;

    const ageCutoff = toPbDate(now - policy.rotationDays * DAY_MS);
    moveToHistory(app, source, history,
        app.findRecordsByFilter(source, "created < {:cutoff}", "created", BATCH_SIZE, 0, { cutoff: ageCutoff }),
        report);

    const total = app.countRecords(source);
    if (total > policy.maxArchiveRows) {
        const overflow = Math.min(total - policy.maxArchiveRows, BATCH_SIZE);
        moveToHistory(app, source, history,
            app.findRecordsByFilter(source, "id != ''", "created", overflow, 0),
            report);
    }

    const purgeCutoff = toPbDate(now - policy.historyRetentionDays * DAY_MS);
    const purgeFilter = hasField(historyCollection, "bln_do_not_delete")
        ? "created < {:cutoff} && bln_do_not_delete != true"
        : "created < {:cutoff}";
    const expired = app.findRecordsByFilter(history, purgeFilter, "created", BATCH_SIZE, 0, { cutoff: purgeCutoff });
    expired.forEach(rec => app.delete(rec));
    report.historyPurged += expired.length;
}

function writeAuditLog(app, report, source, policy, startedAt) {
    const audit = findCollection(app, "tbl_audit_cleanup_logs");
    if (!audit) return;
    const rec = new Record(audit);
    rec.set("txt_trace_id", report.traceId);
    rec.set("txt_trigger_source", source);
    rec.set("int_deleted_sessions", report.prunedCodes.length);
    rec.set("txt_cutoff_timestamp", report.cutoff);
    rec.set("txt_pruned_codes_json", report.prunedCodes);
    rec.set("int_archived_rows", report.archivedRows);
    rec.set("int_history_purged", report.historyPurged);
    rec.set("int_duration_ms", Date.now() - startedAt);
    rec.set("bln_success", report.errors.length === 0);
    rec.set("txt_error_message", report.errors.slice(0, 20).join("\n"));
    app.save(rec);
}

/** Full maintenance pass: stale games -> archives -> *_history -> retention purge, plus an audit row. */
function runMaintenance(app, source) {
    const startedAt = Date.now();
    const policy = loadPolicy(app);
    const cutoffs = {
        active: toPbDate(startedAt - policy.staleDays * DAY_MS),
        idle: toPbDate(startedAt - policy.noMovesDays * DAY_MS)
    };
    const report = {
        traceId: `trc_${source}_${startedAt}_${Math.random().toString(36).substring(2, 8)}`,
        cutoff: cutoffs.active,
        cutoffIdle: cutoffs.idle,
        prunedCodes: [],
        archivedRows: 0,
        historyPurged: 0,
        orphanEvents: 0,
        orphanChatMessages: 0,
        prunedPlayers: 0,
        errors: []
    };

    SESSION_FAMILIES.forEach(family => {
        try {
            sweepStaleSessions(app, family, cutoffs, report);
        } catch (err) {
            report.errors.push(`${family.sessions}: ${err}`);
        }
    });
    try {
        pruneOrphanArcadeEvents(app, cutoffs.active, report);
    } catch (err) {
        report.errors.push(`tbl_arcade_events: ${err}`);
    }
    try {
        pruneOrphanChatMessages(app, cutoffs.active, report);
    } catch (err) {
        report.errors.push(`tbl_chat_messages: ${err}`);
    }
    try {
        pruneIdleArcadePlayers(app, toPbDate(startedAt - policy.guestPlayerDays * DAY_MS), report);
    } catch (err) {
        report.errors.push(`tbl_arcade_players: ${err}`);
    }
    ROTATING_TABLES.forEach(table => {
        try {
            rotateTable(app, table, policy, startedAt, report);
        } catch (err) {
            report.errors.push(`${table}: ${err}`);
        }
    });

    try {
        writeAuditLog(app, report, source, policy, startedAt);
    } catch (err) {
        console.warn(`[SanctuaryMaintenance:${report.traceId}] Could not write audit log: ${err}`);
    }
    console.log(
        `[SanctuaryMaintenance:${report.traceId}] archived ${report.prunedCodes.length} stale games, ` +
        `rotated ${report.archivedRows} rows to history, purged ${report.historyPurged} expired history rows, ` +
        `removed ${report.orphanEvents} orphan events and ${report.prunedPlayers} idle guest players, ` +
        `${report.errors.length} errors`
    );
    return report;
}

/** Runs maintenance only if the last audit row is older than `hours` (PocketHost may hibernate through cron). */
function runIfOverdue(app, source, hours) {
    try {
        const recent = app.findRecordsByFilter(
            "tbl_audit_cleanup_logs",
            "created >= {:since}",
            "-created",
            1,
            0,
            { since: toPbDate(Date.now() - hours * 60 * 60 * 1000) }
        );
        if (recent.length > 0) return null;
    } catch (_err) {
        // No audit table yet: run
    }
    return runMaintenance(app, source);
}

/**
 * Validates an arcade event and links it to its `tbl_arcade_tables` row, creating the table on the
 * first event for a code. Runs before the event is saved, so clients never handle record ids.
 */
function attachArcadeEventToTable(app, event) {
    const code = String(event.getString("session_code") || "").trim().toUpperCase();
    if (!ARCADE_CODE_PATTERN.test(code)) {
        throw new BadRequestError("Invalid arcade table code.");
    }
    event.set("session_code", code);

    let table = null;
    try {
        table = app.findFirstRecordByFilter("tbl_arcade_tables", "session_code = {:code}", { code: code });
    } catch (_notFound) {
        table = new Record(app.findCollectionByNameOrId("tbl_arcade_tables"));
        table.set("session_code", code);
        table.set("game_key", event.getString("game_key"));
        table.set("host_participant_id", event.getString("participant_id"));
        table.set("status", "open");
        table.set("int_event_count", 0);
        app.save(table);
    }
    if (table.getString("status") === "closed") {
        throw new BadRequestError("This arcade table is closed.");
    }
    event.set("table", table.id);
    return table;
}

/**
 * Participants still at a table: those whose latest seat event is a claim rather than a leave.
 */
function seatedParticipants(app, tableId) {
    const latest = {};
    app.findRecordsByFilter("tbl_arcade_events",
        "table = {:table} && (event_type = 'seat_claimed' || event_type = 'seat_left')",
        "created", 0, 0, { table: tableId })
        .forEach((seatEvent) => {
            latest[seatEvent.getString("participant_id")] = seatEvent.getString("event_type");
        });
    return Object.keys(latest).filter((id) => latest[id] === "seat_claimed");
}

/**
 * After an event is stored: bumps the table's activity (which keeps it out of stale cleanup) and
 * keeps the latest full table snapshot so late joiners can load the table even if the host is away.
 */
function recordArcadeTableActivity(app, event) {
    const tableId = event.getString("table");
    if (!tableId) return;
    const table = app.findRecordById("tbl_arcade_tables", tableId);
    table.set("int_event_count", table.getInt("int_event_count") + 1);
    table.set("status", "active");
    table.set("dt_last_event_at", toPbDate(Date.now()));
    // The last human to leave ends the table: bots never play on to an empty room
    if (event.getString("event_type") === "seat_left" && seatedParticipants(app, tableId).length === 0) {
        table.set("status", "closed");
    }
    if (event.getString("event_type") === "action_dispatched") {
        const payload = parseJsonField(event, "payload");
        if (payload && payload.actionType === "state_sync" && payload.payload) {
            table.set("json_last_snapshot", payload.payload);
        }
    }
    app.save(table);
}

/**
 * Chat allows swearing through untouched; only real slurs (the hate-speech category, not general
 * profanity - see the same split in `src/utils/playerValidation.ts`) get blurred, each time with a
 * random-length, random emoji cluster so the same slur never blurs identically twice.
 */
const CHAT_SLUR_WORDS = [
    { word: "nigger", allowSuffix: true },
    { word: "nigga", allowSuffix: true },
    { word: "chink", allowSuffix: true },
    { word: "gook", allowSuffix: true },
    { word: "kike", allowSuffix: true },
    { word: "wetback", allowSuffix: true },
    { word: "faggot", allowSuffix: true },
    { word: "fag", allowSuffix: true },
    { word: "dyke", allowSuffix: true },
    { word: "retard", allowSuffix: true },
    { word: "spastic", allowSuffix: true },
    { word: "spic", allowSuffix: false } // no suffix wildcard: would also blur "spice"
];

const CHAT_BLUR_EMOJI_POOL = [
    "🦆", "🐸", "🧇", "🍩", "🦄", "🙈", "🙊", "🙉", "🥔", "🦕", "🐌", "🧦",
    "🍄", "🦔", "🐢", "🥨", "🐝", "🫠", "🎪", "🤡", "🪩", "🧁", "🦦", "🐙",
    "🫣", "🦩", "🐬", "🧃", "🪄", "🍉"
];

const CHAT_LEET_MAP = { "0": "o", "1": "i", "!": "i", "3": "e", "4": "a", "@": "a", "$": "s", "5": "s", "7": "t" };

function normalizeChatTextForMatch(text) {
    return text.toLowerCase().split("").map(ch => CHAT_LEET_MAP[ch] || ch).join("");
}

function randomChatBlurDisguise() {
    const count = 2 + Math.floor(Math.random() * 3);
    let disguise = "";
    for (let i = 0; i < count; i++) {
        disguise += CHAT_BLUR_EMOJI_POOL[Math.floor(Math.random() * CHAT_BLUR_EMOJI_POOL.length)];
    }
    return disguise;
}

function buildChatSlurRegex() {
    const alternatives = CHAT_SLUR_WORDS.map(w => `${w.word}${w.allowSuffix ? "[a-z]*" : ""}`);
    return new RegExp(`\\b(?:${alternatives.join("|")})\\b`, "gi");
}

/** Server-authoritative slur blur for production (direct browser -> PocketBase writes bypass the Bun server). */
function censorChatMessageSlurs(message) {
    const original = message.getString("txt_message");
    if (!original) return;
    const normalized = normalizeChatTextForMatch(original);
    const pattern = buildChatSlurRegex();
    let censored = "";
    let lastIndex = 0;
    let matchCount = 0;
    let match;
    while ((match = pattern.exec(normalized)) !== null) {
        censored += original.slice(lastIndex, match.index);
        censored += randomChatBlurDisguise();
        lastIndex = match.index + match[0].length;
        matchCount += 1;
    }
    censored += original.slice(lastIndex);
    if (matchCount > 0) {
        message.set("txt_message", censored);
    }
}

/**
 * Enforces a per-sender live chat cooldown (`chat.rate_limit_ms` in `tbl_cfg_system_controls`,
 * default 1000 ms) so a single user cannot exhaust shared PocketHost API or SSE quotas.
 * Setting `dec_val_number` to 0 on an active `chat.rate_limit_ms` control disables the cooldown.
 */
function enforceChatRateLimit(app, message) {
    const senderId = String(message.getString("txt_sender_id") || "").trim();
    if (!senderId || !findCollection(app, "tbl_chat_messages")) return;

    let cooldownMs = POLICY_DEFAULTS["chat.rate_limit_ms"];
    try {
        const ctrl = app.findFirstRecordByFilter(
            "tbl_cfg_system_controls",
            "txt_config_key = {:key} && bln_is_active = true",
            { key: "chat.rate_limit_ms" }
        );
        const configured = ctrl.getFloat("dec_val_number");
        cooldownMs = configured >= 0 ? configured : cooldownMs;
    } catch (_missing) {
        // Use default cooldown
    }
    if (cooldownMs <= 0) return;

    let recent = [];
    try {
        recent = app.findRecordsByFilter(
            "tbl_chat_messages",
            "txt_sender_id = {:sender} && created >= {:since}",
            "-created",
            1,
            0,
            { sender: senderId, since: toPbDate(Date.now() - cooldownMs) }
        );
    } catch (_err) {
        return;
    }
    if (recent.length > 0) {
        throw new BadRequestError("Slow down — please wait a moment before sending another chat message.");
    }
}

/**
 * Links a chat message to its parent game_sessions (if chess) or tbl_arcade_tables (if arcade),
 * so that when the session/table is deleted, the chat message cascades with it.
 * Checks the matching collection first by prefix (`SANCT-` vs arcade) so normal messages only
 * execute 1 SQLite index lookup instead of 2.
 */
function attachChatMessageToSessionOrTable(app, message) {
    const code = message.getString("txt_session_code");
    if (!code || message.getString("session") || message.getString("table")) return;

    const tryChess = () => {
        if (message.getString("session") || !findCollection(app, "game_sessions")) return false;
        try {
            const session = app.findFirstRecordByFilter("game_sessions", "session_code = {:code}", { code: code });
            if (session) {
                message.set("session", session.id);
                return true;
            }
        } catch (_) {}
        return false;
    };

    const tryArcade = () => {
        if (message.getString("table") || !findCollection(app, "tbl_arcade_tables")) return false;
        try {
            const table = app.findFirstRecordByFilter("tbl_arcade_tables", "session_code = {:code}", { code: code });
            if (table) {
                message.set("table", table.id);
                return true;
            }
        } catch (_) {}
        return false;
    };

    if (code.indexOf("SANCT-") === 0) {
        if (!tryChess()) tryArcade();
    } else {
        if (!tryArcade()) tryChess();
    }
}

/**
 * Normalizes `mode` and `timer_rule` on a newly created `game_sessions` record and seeds initial
 * millisecond clock banks (`white_time_ms`, `black_time_ms`, `turn_started_at_ms = 0`).
 */
function initializeChessSessionClock(session) {
    const rawMode = String(session.getString("mode") || "").trim().toLowerCase();
    const normalizedMode = CHESS_GAME_MODES.indexOf(rawMode) >= 0 ? rawMode : "live";
    session.set("mode", normalizedMode);

    const rawRule = String(session.getString("timer_rule") || "").trim().toLowerCase();
    const normalizedRule = CHESS_TIMER_PRESETS_MS[rawRule] ? rawRule : "none";
    session.set("timer_rule", normalizedRule);

    const preset = CHESS_TIMER_PRESETS_MS[normalizedRule];
    if (session.getFloat("white_time_ms") <= 0 && preset.initialMs > 0) {
        session.set("white_time_ms", preset.initialMs);
    }
    if (session.getFloat("black_time_ms") <= 0 && preset.initialMs > 0) {
        session.set("black_time_ms", preset.initialMs);
    }
    if (preset.initialMs === 0) {
        session.set("white_time_ms", 0);
        session.set("black_time_ms", 0);
        session.set("turn_started_at_ms", 0);
    } else if (session.getInt("ply") <= 0) {
        session.set("turn_started_at_ms", 0);
    }
}

/**
 * Fans out a newly created `game_moves` record into `session_events` (`move_made` or `game_over`
 * on server-detected clock flag) and updates `game_sessions` (`fen`, `ply`, `current_turn`,
 * `last_move_san`, `status`, `winner`, `white_time_ms`, `black_time_ms`, `turn_started_at_ms`)
 * inside PocketBase, eliminating 2 extra HTTP requests per chess move from the browser.
 */
function recordChessMoveSideEffects(app, move) {
    const sessionId = move.getString("session");
    if (!sessionId) return;

    const ply = move.getInt("ply");
    const color = move.getString("color") || "w";
    const nextTurn = color === "w" ? "b" : "w";
    const san = move.getString("san");
    const fromSq = move.getString("from_sq");
    const toSq = move.getString("to_sq");
    const promoField = move.getString("promotion");
    const promoMatch = san.match(/=([QRBN])/i);
    const promotion = (promoField || (promoMatch ? promoMatch[1] : "")).toLowerCase();
    const fenAfter = move.getString("fen_after");
    const isCheck = move.getBool("is_check");
    const isCheckmate = move.getBool("is_checkmate");
    const nowMs = Date.now();

    const session = findCollection(app, "game_sessions") ? app.findRecordById("game_sessions", sessionId) : null;
    const rawRule = session ? String(session.getString("timer_rule") || "none").toLowerCase() : "none";
    const timerRule = CHESS_TIMER_PRESETS_MS[rawRule] ? rawRule : "none";
    const preset = CHESS_TIMER_PRESETS_MS[timerRule];

    let whiteTimeMs = 0;
    let blackTimeMs = 0;
    let turnStartedAtMs = 0;
    let timedOutBeforeMove = false;

    if (session && timerRule !== "none") {
        const prevPly = session.getInt("ply");
        const storedWhite = Math.floor(session.getFloat("white_time_ms"));
        const storedBlack = Math.floor(session.getFloat("black_time_ms"));
        whiteTimeMs = (storedWhite > 0 || prevPly > 0) ? storedWhite : preset.initialMs;
        blackTimeMs = (storedBlack > 0 || prevPly > 0) ? storedBlack : preset.initialMs;
        const prevTurnStarted = Math.floor(session.getFloat("turn_started_at_ms"));

        if (ply <= 1 || prevTurnStarted <= 0) {
            // Move 1 arms and starts Black's clock without deducting pre-join waiting time
            turnStartedAtMs = isCheckmate ? 0 : nowMs;
        } else {
            const elapsed = Math.max(0, nowMs - prevTurnStarted);
            const moverBank = color === "w" ? whiteTimeMs : blackTimeMs;
            const remaining = moverBank - elapsed;
            if (remaining <= 0) {
                timedOutBeforeMove = true;
                if (color === "w") whiteTimeMs = 0;
                else blackTimeMs = 0;
                turnStartedAtMs = 0;
            } else {
                const updatedBank = remaining + preset.incrementMs;
                if (color === "w") whiteTimeMs = updatedBank;
                else blackTimeMs = updatedBank;
                turnStartedAtMs = isCheckmate ? 0 : nowMs;
            }
        }
    }

    const eventsCollection = findCollection(app, "session_events");
    if (timedOutBeforeMove && session) {
        session.set("status", "completed");
        session.set("termination_reason", "timeout");
        session.set("winner", nextTurn);
        session.set("white_time_ms", whiteTimeMs);
        session.set("black_time_ms", blackTimeMs);
        session.set("turn_started_at_ms", 0);
        app.save(session);

        if (eventsCollection) {
            const overRec = new Record(eventsCollection);
            overRec.set("session", sessionId);
            overRec.set("event_type", "game_over");
            overRec.set("event_seq", nowMs * 1000 + (ply % 1000));
            overRec.set("payload", {
                status: "timeout",
                winner: nextTurn,
                reason: "timeout",
                flaggedColor: color,
                whiteTimeMs: whiteTimeMs,
                blackTimeMs: blackTimeMs
            });
            app.save(overRec);
        }
        return;
    }

    if (eventsCollection) {
        const payload = {
            ply: ply,
            moveNumber: Math.ceil(ply / 2),
            color: color,
            san: san,
            uci: `${fromSq}${toSq}${promotion}`,
            fen: fenAfter,
            turn: nextTurn,
            status: isCheckmate ? "checkmate" : (isCheck ? "check" : "in_progress")
        };
        if (timerRule !== "none") {
            payload.timerRule = timerRule;
            payload.whiteTimeMs = whiteTimeMs;
            payload.blackTimeMs = blackTimeMs;
            payload.turnStartedAtMs = turnStartedAtMs;
        }
        const eventRec = new Record(eventsCollection);
        eventRec.set("session", sessionId);
        eventRec.set("event_type", "move_made");
        eventRec.set("event_seq", nowMs * 1000 + (ply % 1000));
        eventRec.set("payload", payload);
        app.save(eventRec);
    }

    if (session && ply >= session.getInt("ply")) {
        session.set("fen", fenAfter);
        session.set("ply", ply);
        session.set("current_turn", nextTurn);
        session.set("last_move_san", san);
        session.set("status", isCheckmate ? "completed" : "in_progress");
        session.set("winner", isCheckmate ? color : "");
        if (isCheckmate) {
            session.set("termination_reason", "checkmate");
        }
        if (timerRule !== "none") {
            session.set("white_time_ms", whiteTimeMs);
            session.set("black_time_ms", blackTimeMs);
            session.set("turn_started_at_ms", turnStartedAtMs);
        }
        app.save(session);
    }
}

/**
 * Deletes chat messages that never got linked to a session or table (the lookup in
 * `attachChatMessageToSessionOrTable` found nothing) once they go idle. Messages that are linked
 * are never touched here: they cascade away with their own session/table in `sweepStaleSessions`,
 * which already skips any session flagged `do_not_delete`, so a pinned or still-active match keeps
 * its chat history regardless of how old individual messages are.
 */
function pruneOrphanChatMessages(app, cutoff, report) {
    if (!findCollection(app, "tbl_chat_messages")) return;
    const orphans = app.findRecordsByFilter(
        "tbl_chat_messages",
        "session = '' && table = '' && created < {:cutoff}",
        "created",
        BATCH_SIZE * 5,
        0,
        { cutoff: cutoff }
    );
    orphans.forEach(msg => {
        try {
            app.delete(msg);
            report.orphanChatMessages += 1;
        } catch (err) {
            report.errors.push(`tbl_chat_messages/${msg.id}: ${err}`);
        }
    });
}

module.exports = {
    ARCADE_CODE_PATTERN,
    CHESS_GAME_MODES,
    CHESS_TIMER_PRESETS_MS,
    POLICY_DEFAULTS,
    ROTATING_TABLES,
    SESSION_FAMILIES,
    attachArcadeEventToTable,
    attachChatMessageToSessionOrTable,
    censorChatMessageSlurs,
    enforceChatRateLimit,
    initializeChessSessionClock,
    loadPolicy,
    pruneIdleArcadePlayers,
    pruneOrphanChatMessages,
    recordArcadeTableActivity,
    recordChessMoveSideEffects,
    seatedParticipants,
    rotateTable,
    runIfOverdue,
    runMaintenance,
    sweepStaleSessions,
    toPbDate
};
