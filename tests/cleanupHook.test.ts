import { describe, expect, it } from 'bun:test';
import fs from 'fs';
import path from 'path';
import vm from 'vm';

const hooksDir = path.resolve(__dirname, '../pb_hooks');
const libSource = fs.readFileSync(path.join(hooksDir, 'sanctuary_maintenance.js'), 'utf8');
const cleanupSource = fs.readFileSync(path.join(hooksDir, 'cleanup.pb.js'), 'utf8');
const tablesSource = fs.readFileSync(path.join(hooksDir, 'arcade_tables.pb.js'), 'utf8');

const DAY = 24 * 60 * 60 * 1000;
const pbDate = (ms: number) => new Date(ms).toISOString().replace('T', ' ');

class BadRequestError extends Error {}

/** Minimal in-memory stand-in for the PocketBase JSVM app, records and collections. */
class FakeCollection {
  constructor(public readonly name: string,
              public readonly fieldList: readonly string[]) {}
  public get fields() {
    const names = ['id', ...this.fieldList, 'created', 'updated'];
    return {
      fieldNames: () => names,
      getByName: (n: string) => (names.includes(n) ? { name: n } : null)
    };
  }
}

let idSeq = 0;
class FakeRecord {
  public id: string;
  public data: Record<string, any>;
  constructor(public readonly collection: FakeCollection,
              data: Record<string, any> = {}) {
    this.id = data.id ?? `rec_${++idSeq}`;
    this.data = { created: pbDate(Date.now()), updated: pbDate(Date.now()), ...data };
  }
  get(k: string) { return this.data[k]; }
  set(k: string, v: any) { this.data[k] = v; }
  getString(k: string) {
    const v = this.data[k];
    return v === undefined || v === null ? '' : typeof v === 'string' ? v : JSON.stringify(v);
  }
  getBool(k: string) { return Boolean(this.data[k]); }
  getInt(k: string) { return Number(this.data[k] ?? 0) | 0; }
  getFloat(k: string) { return Number(this.data[k] ?? 0); }
}

interface FakeAppOptions {
  readonly failTransactionsFor?: string;
  readonly throwOnFind?: string;
}

const createApp = (schema: Record<string, readonly string[]>,
                   options: FakeAppOptions = {}) => {
  const collections = new Map(Object.entries(schema).map(([n, f]) => [n, new FakeCollection(n, f)]));
  const rows = new Map<string, FakeRecord[]>([...collections.keys()].map(n => [n, []]));
  const movesFilterPattern = /^(\w+) (>|<=) 0 && updated < \{:cutoff\} && do_not_delete != true$/;
  const matches = (r: FakeRecord, filter: string, p: Record<string, any>) => {
    const movesMatch = filter.match(movesFilterPattern);
    if (movesMatch) {
      const [, field, op] = movesMatch as [string, string, '>' | '<='];
      const fieldVal = Number(r.data[field] ?? 0);
      const passesMoves = op === '>' ? fieldVal > 0 : fieldVal <= 0;
      return passesMoves && r.data.updated < p.cutoff && !r.data.do_not_delete;
    }
    switch (filter) {
      case 'updated < {:cutoff} && do_not_delete != true':
        return r.data.updated < p.cutoff && !r.data.do_not_delete;
      case "table = '' && updated < {:cutoff} && do_not_delete != true":
        return !r.data.table && r.data.updated < p.cutoff && !r.data.do_not_delete;
      case "session = '' && table = '' && created < {:cutoff}":
        return !r.data.session && !r.data.table && r.data.created < p.cutoff;
      case 'created < {:cutoff}':
        return r.data.created < p.cutoff;
      case 'created < {:cutoff} && bln_do_not_delete != true':
        return r.data.created < p.cutoff && !r.data.bln_do_not_delete;
      case 'created >= {:since}':
        return r.data.created >= p.since;
      case 'txt_sender_id = {:sender} && created >= {:since}':
        return r.data.txt_sender_id === p.sender && r.data.created >= p.since;
      case "id != ''":
        return true;
      case 'txt_config_key = {:key} && bln_is_active = true':
        return r.data.txt_config_key === p.key && r.data.bln_is_active === true;
      case 'session_code = {:code}':
        return r.data.session_code === p.code;
      case 'participant_id = {:id}':
        return r.data.participant_id === p.id;
      case "table = {:table} && (event_type = 'seat_claimed' || event_type = 'seat_left')":
        return r.data.table === p.table && ['seat_claimed', 'seat_left'].includes(r.data.event_type);
      default:
        throw new Error(`unsupported filter ${filter}`);
    }
  };
  const app: any = {
    rows,
    findCollectionByNameOrId: (n: string) => {
      const c = collections.get(n);
      if (!c) throw new Error(`missing collection ${n}`);
      return c;
    },
    findRecordsByFilter: (n: string, filter: string, sort: string, limit: number, _o: number, p: Record<string, any> = {}) => {
      if (options.throwOnFind === n) throw new Error(`find failed for ${n}`);
      const key = sort.replace('-', '');
      const list = (rows.get(n) ?? []).filter(r => matches(r, filter, p))
        .sort((a, b) => (a.data[key] < b.data[key] ? -1 : 1));
      // PocketBase treats a limit of 0 as no limit
      return (sort.startsWith('-') ? list.reverse() : list).slice(0, limit > 0 ? limit : undefined);
    },
    findFirstRecordByFilter: (n: string, filter: string, p: Record<string, any>) => {
      const hit = app.findRecordsByFilter(n, filter, 'created', 1, 0, p)[0];
      if (!hit) throw new Error('not found');
      return hit;
    },
    findRecordById: (n: string, id: string) => {
      const hit = (rows.get(n) ?? []).find(r => r.id === id);
      if (!hit) throw new Error('not found');
      return hit;
    },
    countRecords: (n: string) => (rows.get(n) ?? []).length,
    save: (r: FakeRecord) => {
      const list = rows.get(r.collection.name)!;
      if (!list.includes(r)) list.push(r);
      r.data.updated = r.data.updated ?? pbDate(Date.now());
    },
    delete: (r: FakeRecord) => {
      const list = rows.get(r.collection.name)!;
      list.splice(list.indexOf(r), 1);
    },
    runInTransaction: (fn: (tx: any) => void) => {
      if (options.failTransactionsFor && JSON.stringify([...rows.keys()]).includes(options.failTransactionsFor)) {
        throw new Error('transaction aborted');
      }
      fn(app);
    },
    insert: (n: string, data: Record<string, any>) => {
      const rec = new FakeRecord(collections.get(n)!, data);
      rows.get(n)!.push(rec);
      return rec;
    }
  };
  return app;
};

const loadLib = () => {
  const module = { exports: {} as any };
  vm.runInNewContext(libSource, {
    module,
    Record: FakeRecord,
    BadRequestError,
    console: { log: () => {}, warn: () => {}, error: () => {} },
    Date,
    Math,
    JSON,
    Object,
    String,
    Boolean
  });
  return module.exports;
};

const AUDIT_FIELDS = ['txt_trace_id', 'txt_trigger_source', 'int_deleted_sessions', 'txt_cutoff_timestamp', 'txt_pruned_codes_json',
                      'int_duration_ms', 'bln_success', 'txt_error_message', 'int_archived_rows', 'int_history_purged'];
const SNAPSHOT_FIELDS = ['txt_session_code', 'txt_game_key', 'int_event_count', 'json_snapshot_payload', 'txt_pruned_reason', 'bln_do_not_delete'];
const CHESS_SNAPSHOT_FIELDS = ['txt_session_code', 'txt_final_fen', 'txt_white_player', 'txt_black_player', 'txt_winner', 'txt_status',
                               'int_total_plies', 'txt_pgn', 'json_snapshot_payload', 'txt_pruned_reason', 'bln_do_not_delete'];

const fullSchema = () => ({
  tbl_cfg_system_controls: ['txt_config_key', 'dec_val_number', 'bln_is_active'],
  tbl_audit_cleanup_logs: AUDIT_FIELDS,
  tbl_audit_cleanup_logs_history: AUDIT_FIELDS,
  game_sessions: ['session_code', 'fen', 'status', 'ply', 'current_turn', 'last_move_san', 'winner', 'do_not_delete'],
  session_events: ['session', 'event_type', 'event_seq', 'payload'],
  game_moves: ['session', 'ply', 'color', 'from_sq', 'to_sq', 'promotion', 'san', 'fen_after', 'is_check', 'is_checkmate'],
  tbl_archived_game_snapshots: CHESS_SNAPSHOT_FIELDS,
  tbl_archived_game_snapshots_history: CHESS_SNAPSHOT_FIELDS,
  tbl_uno_sessions: ['session_code', 'status', 'do_not_delete'],
  tbl_archived_uno_snapshots: ['txt_session_code', 'json_snapshot_payload', 'bln_do_not_delete'],
  tbl_archived_uno_snapshots_history: ['txt_session_code', 'json_snapshot_payload'],
  tbl_arcade_tables: ['session_code', 'game_key', 'host_participant_id', 'status', 'int_event_count', 'dt_last_event_at', 'json_last_snapshot', 'do_not_delete'],
  tbl_arcade_events: ['table', 'session_code', 'game_key', 'participant_id', 'event_type', 'event_seq', 'payload', 'do_not_delete'],
  tbl_arcade_players: ['email', 'txt_display_name'],
  tbl_archived_arcade_snapshots: SNAPSHOT_FIELDS,
  tbl_archived_arcade_snapshots_history: SNAPSHOT_FIELDS,
  tbl_chat_messages: ['session', 'table', 'txt_session_code', 'txt_sender_id', 'txt_sender_name', 'txt_sender_role', 'txt_message']
});

describe('PocketHost maintenance library (sanctuary_maintenance.js)', () => {
  it('reads the retention policy from tbl_cfg_system_controls with safe defaults', () => {
    const lib = loadLib();
    const app = createApp(fullSchema());
    expect(lib.loadPolicy(app)).toEqual({ staleDays: 3, noMovesDays: 5, rotationDays: 30, maxArchiveRows: 5000, historyRetentionDays: 365, guestPlayerDays: 30 });

    app.insert('tbl_cfg_system_controls', { txt_config_key: 'system.stale_session_days', dec_val_number: 7, bln_is_active: true });
    app.insert('tbl_cfg_system_controls', { txt_config_key: 'system.archive_max_rows', dec_val_number: 0, bln_is_active: true });
    app.insert('tbl_cfg_system_controls', { txt_config_key: 'system.archive_rotation_days', dec_val_number: 9, bln_is_active: false });
    const policy = lib.loadPolicy(app);
    expect(policy.staleDays).toBe(7);
    expect(policy.maxArchiveRows).toBe(5000);
    expect(policy.rotationDays).toBe(30);
  });

  it('archives stale games into their snapshot tables and keeps pinned or active ones', () => {
    const lib = loadLib();
    const app = createApp(fullSchema());
    const old = pbDate(Date.now() - 10 * DAY);
    app.insert('game_sessions', { session_code: 'SANCT-OLD', fen: 'fen1', status: 'in_progress', ply: 12, updated: old });
    app.insert('game_sessions', { session_code: 'SANCT-PIN', fen: 'fen2', status: 'in_progress', do_not_delete: true, updated: old });
    app.insert('game_sessions', { session_code: 'SANCT-NEW', fen: 'fen3', status: 'in_progress' });
    app.insert('tbl_uno_sessions', { session_code: 'UNO-OLD', status: 'playing', updated: old });
    app.insert('tbl_arcade_tables', { session_code: 'UNO-TBL1', game_key: 'uno', status: 'active', int_event_count: 4,
                                      json_last_snapshot: { version: 1 }, updated: old });

    const report = lib.runMaintenance(app, 'test');
    expect([...report.prunedCodes].sort()).toEqual(['SANCT-OLD', 'UNO-OLD', 'UNO-TBL1']);
    expect(app.rows.get('game_sessions').map((r: FakeRecord) => r.data.session_code).sort()).toEqual(['SANCT-NEW', 'SANCT-PIN']);

    const chessSnap = app.rows.get('tbl_archived_game_snapshots')[0];
    expect(chessSnap.data.txt_final_fen).toBe('fen1');
    expect(chessSnap.data.int_total_plies).toBe(12);
    expect(chessSnap.data.txt_pruned_reason).toBe('stale_inactivity');

    const tableSnap = app.rows.get('tbl_archived_arcade_snapshots')[0];
    expect(tableSnap.data.txt_game_key).toBe('uno');
    expect(tableSnap.data.json_snapshot_payload.lastSnapshot).toEqual({ version: 1 });

    const audit = app.rows.get('tbl_audit_cleanup_logs')[0];
    expect(audit.data.bln_success).toBe(true);
    expect(audit.data.int_deleted_sessions).toBe(3);
  });

  it('gives a session with zero moves/events a longer 5-day grace period than one with moves (3 days)', () => {
    const lib = loadLib();
    const app = createApp(fullSchema());
    const fourDaysOld = pbDate(Date.now() - 4 * DAY);
    const sixDaysOld = pbDate(Date.now() - 6 * DAY);

    // Has moves (ply > 0): swept once past the normal 3-day threshold.
    app.insert('game_sessions', { session_code: 'SANCT-PLAYED', fen: 'fen1', status: 'in_progress', ply: 5, updated: fourDaysOld });
    // Zero moves, only 4 days old: still inside the 5-day no-moves grace period, so it survives.
    app.insert('game_sessions', { session_code: 'SANCT-EMPTY-YOUNG', fen: 'start', status: 'waiting', ply: 0, updated: fourDaysOld });
    // Zero moves, 6 days old: past the 5-day no-moves threshold, so it gets swept too.
    app.insert('game_sessions', { session_code: 'SANCT-EMPTY-OLD', fen: 'start', status: 'waiting', ply: 0, updated: sixDaysOld });

    // Same split for arcade tables, using int_event_count as the "moves" proxy.
    app.insert('tbl_arcade_tables', { session_code: 'UNO-PLAYED', game_key: 'uno', status: 'active', int_event_count: 3, updated: fourDaysOld });
    app.insert('tbl_arcade_tables', { session_code: 'UNO-EMPTY-YOUNG', game_key: 'uno', status: 'open', int_event_count: 0, updated: fourDaysOld });
    app.insert('tbl_arcade_tables', { session_code: 'UNO-EMPTY-OLD', game_key: 'uno', status: 'open', int_event_count: 0, updated: sixDaysOld });

    const report = lib.runMaintenance(app, 'test');

    expect([...report.prunedCodes].sort()).toEqual(['SANCT-EMPTY-OLD', 'SANCT-PLAYED', 'UNO-EMPTY-OLD', 'UNO-PLAYED']);
    expect(app.rows.get('game_sessions').map((r: FakeRecord) => r.data.session_code).sort()).toEqual(['SANCT-EMPTY-YOUNG']);
    expect(app.rows.get('tbl_arcade_tables').map((r: FakeRecord) => r.data.session_code).sort()).toEqual(['UNO-EMPTY-YOUNG']);
  });

  it('rotates archives to *_history by age and by row cap, then purges expired history', () => {
    const lib = loadLib();
    const app = createApp(fullSchema());
    app.insert('tbl_cfg_system_controls', { txt_config_key: 'system.archive_max_rows', dec_val_number: 2, bln_is_active: true });
    const now = Date.now();
    app.insert('tbl_archived_uno_snapshots', { txt_session_code: 'UNO-AGED', created: pbDate(now - 40 * DAY) });
    ['UNO-A', 'UNO-B', 'UNO-C', 'UNO-D'].forEach((code, i) =>
      app.insert('tbl_archived_uno_snapshots', { txt_session_code: code, created: pbDate(now - (10 - i) * DAY) }));
    app.insert('tbl_archived_uno_snapshots_history', { txt_session_code: 'UNO-ANCIENT', created: pbDate(now - 400 * DAY) });
    app.insert('tbl_archived_game_snapshots_history', { txt_session_code: 'SANCT-KEEP', bln_do_not_delete: true, created: pbDate(now - 400 * DAY) });
    app.insert('tbl_archived_game_snapshots_history', { txt_session_code: 'SANCT-GONE', created: pbDate(now - 400 * DAY) });

    const report = lib.runMaintenance(app, 'test');
    const remaining = app.rows.get('tbl_archived_uno_snapshots').map((r: FakeRecord) => r.data.txt_session_code);
    expect(remaining).toEqual(['UNO-C', 'UNO-D']);
    const history = app.rows.get('tbl_archived_uno_snapshots_history').map((r: FakeRecord) => r.data.txt_session_code).sort();
    expect(history).toEqual(['UNO-A', 'UNO-AGED', 'UNO-B']);
    expect(app.rows.get('tbl_archived_game_snapshots_history').map((r: FakeRecord) => r.data.txt_session_code)).toEqual(['SANCT-KEEP']);
    expect(report.archivedRows).toBe(3);
    expect(report.historyPurged).toBe(2);
  });

  it('prunes idle orphan arcade events and records per-table failures without aborting', () => {
    const lib = loadLib();
    const app = createApp(fullSchema(), { throwOnFind: 'tbl_uno_sessions' });
    const old = pbDate(Date.now() - 10 * DAY);
    app.insert('tbl_arcade_events', { session_code: 'UNO-LEGACY', updated: old });
    app.insert('tbl_arcade_events', { session_code: 'UNO-LINKED', table: 'tbl_1', updated: old });

    const report = lib.runMaintenance(app, 'test');
    expect(report.orphanEvents).toBe(1);
    expect(app.rows.get('tbl_arcade_events').length).toBe(1);
    expect(report.errors.some((e: string) => e.includes('tbl_uno_sessions'))).toBe(true);
    expect(app.rows.get('tbl_audit_cleanup_logs')[0].data.bln_success).toBe(false);
  });

  it('prunes only idle orphan chat messages, leaving session-linked messages for the session cascade', () => {
    const lib = loadLib();
    const app = createApp(fullSchema());
    const old = pbDate(Date.now() - 10 * DAY);
    app.insert('tbl_chat_messages', { txt_session_code: 'SANCT-GONE', txt_message: 'never linked', created: old });
    app.insert('tbl_chat_messages', { txt_session_code: 'SANCT-NEW', txt_message: 'fresh orphan' });
    app.insert('tbl_chat_messages', { txt_session_code: 'SANCT-PIN', session: 'sess_1', txt_message: 'old but linked', created: old });

    const report = lib.runMaintenance(app, 'test');
    expect(report.orphanChatMessages).toBe(1);
    const remaining = app.rows.get('tbl_chat_messages').map((r: FakeRecord) => r.data.txt_session_code).sort();
    expect(remaining).toEqual(['SANCT-NEW', 'SANCT-PIN']);
  });

  it('records a failed chat message lookup without aborting maintenance', () => {
    const lib = loadLib();
    const app = createApp(fullSchema(), { throwOnFind: 'tbl_chat_messages' });
    const report = lib.runMaintenance(app, 'test');
    expect(report.errors.some((e: string) => e.startsWith('tbl_chat_messages:'))).toBe(true);
  });

  it('removes idle guest players but keeps new ones and players with live table events', () => {
    const lib = loadLib();
    const app = createApp(fullSchema());
    const old = pbDate(Date.now() - 45 * DAY);
    app.insert('tbl_arcade_players', { id: 'gone', created: old });
    app.insert('tbl_arcade_players', { id: 'seated', created: old });
    app.insert('tbl_arcade_players', { id: 'fresh' });
    app.insert('tbl_arcade_events', { session_code: 'UNO-LIVE', table: 'tbl_1', participant_id: 'seated' });

    const report = lib.runMaintenance(app, 'test');
    expect(report.prunedPlayers).toBe(1);
    expect(app.rows.get('tbl_arcade_players').map((r: FakeRecord) => r.id).sort()).toEqual(['fresh', 'seated']);
  });

  it('records a failed guest player lookup without aborting maintenance', () => {
    const lib = loadLib();
    const app = createApp(fullSchema(), { throwOnFind: 'tbl_arcade_players' });
    const report = lib.runMaintenance(app, 'test');
    expect(report.errors.some((e: string) => e.startsWith('tbl_arcade_players:'))).toBe(true);

    const perPlayer = createApp(fullSchema(), { throwOnFind: 'tbl_arcade_events' });
    perPlayer.insert('tbl_arcade_players', { id: 'p1', created: pbDate(Date.now() - 45 * DAY) });
    const perPlayerReport = lib.runMaintenance(perPlayer, 'test');
    expect(perPlayerReport.errors.some((e: string) => e.startsWith('tbl_arcade_players/p1'))).toBe(true);
    expect(perPlayer.rows.get('tbl_arcade_players').length).toBe(1);
  });

  it('keeps a stale game when its archive transaction fails', () => {
    const lib = loadLib();
    const app = createApp(fullSchema(), { failTransactionsFor: 'game_sessions' });
    app.insert('game_sessions', { session_code: 'SANCT-OLD', updated: pbDate(Date.now() - 10 * DAY) });
    const report = lib.runMaintenance(app, 'test');
    expect(app.rows.get('game_sessions').length).toBe(1);
    expect(report.errors.length).toBeGreaterThan(0);
  });

  it('only runs opportunistic maintenance when the last audit is overdue', () => {
    const lib = loadLib();
    const app = createApp(fullSchema());
    expect(lib.runIfOverdue(app, 'wake_hook', 12)).not.toBeNull();
    expect(lib.runIfOverdue(app, 'wake_hook', 12)).toBeNull();
    expect(app.rows.get('tbl_audit_cleanup_logs').length).toBe(1);
  });

  it('validates arcade event codes, links events to their table, and records activity', () => {
    const lib = loadLib();
    const app = createApp(fullSchema());
    const event = (data: Record<string, any>) => new FakeRecord(app.findCollectionByNameOrId('tbl_arcade_events'), data);

    expect(() => lib.attachArcadeEventToTable(app, event({ session_code: 'not a code' }))).toThrow('Invalid arcade table code.');

    const first = event({ session_code: 'uno-abc123', game_key: 'uno', participant_id: 'usr_host', event_type: 'seat_claimed', payload: {} });
    const table = lib.attachArcadeEventToTable(app, first);
    expect(first.data.session_code).toBe('UNO-ABC123');
    expect(first.data.table).toBe(table.id);
    expect(table.data.host_participant_id).toBe('usr_host');
    app.save(first);
    lib.recordArcadeTableActivity(app, first);
    expect(table.data.status).toBe('active');
    expect(table.data.int_event_count).toBe(1);

    const sync = event({ session_code: 'UNO-ABC123', participant_id: 'usr_guest', event_type: 'action_dispatched',
                         payload: { actionType: 'state_sync', payload: { version: 1, state: { n: 2 } } } });
    expect(lib.attachArcadeEventToTable(app, sync).id).toBe(table.id);
    lib.recordArcadeTableActivity(app, sync);
    expect(table.data.json_last_snapshot).toEqual({ version: 1, state: { n: 2 } });
    expect(table.data.host_participant_id).toBe('usr_host');

    lib.recordArcadeTableActivity(app, event({ event_type: 'seat_left' }));
    lib.recordArcadeTableActivity(app, event({ table: table.id, event_type: 'action_dispatched', payload: '{not json' }));
    expect(table.data.json_last_snapshot).toEqual({ version: 1, state: { n: 2 } });

    table.data.status = 'closed';
    expect(() => lib.attachArcadeEventToTable(app, event({ session_code: 'UNO-ABC123' }))).toThrow('This arcade table is closed.');
  });

  it('blurs chat message slurs with random emoji in place, leaving profanity and clean messages untouched', () => {
    const lib = loadLib();
    const app = createApp(fullSchema());
    const slur = new FakeRecord(app.findCollectionByNameOrId('tbl_chat_messages'),
                                { txt_session_code: 'SANCT-A', txt_message: 'you absolute retard, nice move' });
    lib.censorChatMessageSlurs(slur);
    expect(slur.data.txt_message).not.toContain('retard');
    expect(slur.data.txt_message.startsWith('you absolute ')).toBe(true);
    expect(slur.data.txt_message.endsWith(', nice move')).toBe(true);

    const profane = new FakeRecord(app.findCollectionByNameOrId('tbl_chat_messages'),
                                   { txt_session_code: 'SANCT-A', txt_message: 'this is such bullshit honestly' });
    lib.censorChatMessageSlurs(profane);
    expect(profane.data.txt_message).toBe('this is such bullshit honestly');

    const clean = new FakeRecord(app.findCollectionByNameOrId('tbl_chat_messages'),
                                 { txt_session_code: 'SANCT-A', txt_message: 'good move, well played!' });
    lib.censorChatMessageSlurs(clean);
    expect(clean.data.txt_message).toBe('good move, well played!');

    const empty = new FakeRecord(app.findCollectionByNameOrId('tbl_chat_messages'), { txt_session_code: 'SANCT-A', txt_message: '' });
    expect(() => lib.censorChatMessageSlurs(empty)).not.toThrow();
  });

  it('ends a live table once its last human player leaves', () => {
    const lib = loadLib();
    const app = createApp(fullSchema());
    let clock = 0;
    const seatEvent = (participant: string,
                       type: string) => {
      const record = new FakeRecord(app.findCollectionByNameOrId('tbl_arcade_events'),
                                    { session_code: 'UNO-LEAVE1', participant_id: participant, event_type: type, payload: {} });
      lib.attachArcadeEventToTable(app, record);
      record.data.created = pbDate(++clock);
      app.save(record);
      lib.recordArcadeTableActivity(app, record);
      return app.findRecordById('tbl_arcade_tables', record.data.table);
    };

    seatEvent('usr_host', 'seat_claimed');
    seatEvent('usr_guest', 'seat_claimed');
    expect(seatEvent('usr_guest', 'seat_left').data.status).toBe('active');
    // A guest who comes back counts as seated again
    seatEvent('usr_guest', 'seat_claimed');
    expect(seatEvent('usr_host', 'seat_left').data.status).toBe('active');
    const table = seatEvent('usr_guest', 'seat_left');
    expect(table.data.status).toBe('closed');
    expect(lib.seatedParticipants(app, table.id)).toEqual([]);
    expect(() => seatEvent('usr_late', 'seat_claimed')).toThrow('This arcade table is closed.');
  });

  it('enforces per-sender chat rate limits from tbl_cfg_system_controls and falls open on lookup errors', () => {
    const lib = loadLib();
    const app = createApp(fullSchema());
    const chatCol = app.findCollectionByNameOrId('tbl_chat_messages');

    const msg1 = new FakeRecord(chatCol, { txt_session_code: 'UNO-CHAT1', txt_sender_id: 'usr_1', txt_message: 'first' });
    expect(() => lib.enforceChatRateLimit(app, msg1)).not.toThrow();
    app.save(msg1);

    // Rapid second message from the same sender within 1000ms is rejected
    const msg2 = new FakeRecord(chatCol, { txt_session_code: 'UNO-CHAT1', txt_sender_id: 'usr_1', txt_message: 'spam' });
    expect(() => lib.enforceChatRateLimit(app, msg2)).toThrow('Slow down');

    // A different sender is unaffected
    const peerMsg = new FakeRecord(chatCol, { txt_session_code: 'UNO-CHAT1', txt_sender_id: 'usr_2', txt_message: 'hello' });
    expect(() => lib.enforceChatRateLimit(app, peerMsg)).not.toThrow();

    // Setting chat.rate_limit_ms = 0 disables the cooldown
    app.insert('tbl_cfg_system_controls', { txt_config_key: 'chat.rate_limit_ms', dec_val_number: 0, bln_is_active: true });
    expect(() => lib.enforceChatRateLimit(app, msg2)).not.toThrow();

    // Empty sender or DB lookup failure falls open safely
    expect(() => lib.enforceChatRateLimit(app, new FakeRecord(chatCol, { txt_sender_id: '' }))).not.toThrow();
    const brokenApp = createApp(fullSchema(), { throwOnFind: 'tbl_chat_messages' });
    expect(() => lib.enforceChatRateLimit(brokenApp, msg1)).not.toThrow();
  });

  it('attaches chat messages via prefix-directed lookup (SANCT- vs arcade) with cross-collection fallback', () => {
    const lib = loadLib();
    const app = createApp(fullSchema());
    const chatCol = app.findCollectionByNameOrId('tbl_chat_messages');
    const sess = app.insert('game_sessions', { session_code: 'SANCT-CH1', fen: 'start', status: 'in_progress', ply: 0 });
    const tbl = app.insert('tbl_arcade_tables', { session_code: 'UNO-TB1', game_key: 'uno', status: 'active' });
    const weirdChess = app.insert('game_sessions', { session_code: 'CUSTOM-CHESS', fen: 'start', status: 'in_progress', ply: 0 });
    const weirdArcade = app.insert('tbl_arcade_tables', { session_code: 'SANCT-ARCADE', game_key: 'uno', status: 'active' });

    const chessChat = new FakeRecord(chatCol, { txt_session_code: 'SANCT-CH1', txt_message: 'e4!' });
    lib.attachChatMessageToSessionOrTable(app, chessChat);
    expect(chessChat.data.session).toBe(sess.id);
    expect(chessChat.data.table).toBeUndefined();

    const arcadeChat = new FakeRecord(chatCol, { txt_session_code: 'UNO-TB1', txt_message: 'draw 4!' });
    lib.attachChatMessageToSessionOrTable(app, arcadeChat);
    expect(arcadeChat.data.table).toBe(tbl.id);

    const fallbackChess = new FakeRecord(chatCol, { txt_session_code: 'CUSTOM-CHESS', txt_message: 'hi' });
    lib.attachChatMessageToSessionOrTable(app, fallbackChess);
    expect(fallbackChess.data.session).toBe(weirdChess.id);

    const fallbackArcade = new FakeRecord(chatCol, { txt_session_code: 'SANCT-ARCADE', txt_message: 'hi' });
    lib.attachChatMessageToSessionOrTable(app, fallbackArcade);
    expect(fallbackArcade.data.table).toBe(weirdArcade.id);

    // Already linked or blank code is a no-op
    const prelinked = new FakeRecord(chatCol, { txt_session_code: 'SANCT-CH1', session: 'keep_me' });
    lib.attachChatMessageToSessionOrTable(app, prelinked);
    expect(prelinked.data.session).toBe('keep_me');
  });

  it('fans out game_moves into session_events and updates game_sessions atomically on the server', () => {
    const lib = loadLib();
    const app = createApp(fullSchema());
    const sess = app.insert('game_sessions', {
      session_code: 'SANCT-MV1',
      fen: 'start',
      status: 'waiting',
      ply: 0,
      current_turn: 'w'
    });
    const movesCol = app.findCollectionByNameOrId('game_moves');

    // Normal check move + SAN-inferred promotion
    const move1 = new FakeRecord(movesCol, {
      session: sess.id,
      ply: 1,
      color: 'w',
      from_sq: 'e7',
      to_sq: 'e8',
      san: 'e8=Q+',
      fen_after: 'fen_after_prom',
      is_check: true,
      is_checkmate: false
    });
    lib.recordChessMoveSideEffects(app, move1);

    const evt1 = app.rows.get('session_events')[0]!;
    expect(evt1.data.event_type).toBe('move_made');
    expect(evt1.data.payload).toEqual({
      ply: 1,
      moveNumber: 1,
      color: 'w',
      san: 'e8=Q+',
      uci: 'e7e8q',
      fen: 'fen_after_prom',
      turn: 'b',
      status: 'check'
    });
    expect(sess.data.fen).toBe('fen_after_prom');
    expect(sess.data.ply).toBe(1);
    expect(sess.data.current_turn).toBe('b');
    expect(sess.data.status).toBe('in_progress');
    expect(sess.data.winner).toBe('');

    // Checkmate move updates status='completed' and winner
    const mateMove = new FakeRecord(movesCol, {
      session: sess.id,
      ply: 2,
      color: 'b',
      from_sq: 'd8',
      to_sq: 'h4',
      promotion: '',
      san: 'Qh4#',
      fen_after: 'fen_mate',
      is_check: true,
      is_checkmate: true
    });
    lib.recordChessMoveSideEffects(app, mateMove);
    expect(sess.data.status).toBe('completed');
    expect(sess.data.winner).toBe('b');
    expect(app.rows.get('session_events')[1]!.data.payload.status).toBe('checkmate');

    // Stale lower-ply write never regresses game_sessions; missing session is a safe no-op
    lib.recordChessMoveSideEffects(app, new FakeRecord(movesCol, { session: sess.id, ply: 1, color: 'w', from_sq: 'a2', to_sq: 'a3', san: 'a3', fen_after: 'stale' }));
    expect(sess.data.fen).toBe('fen_mate');
    expect(() => lib.recordChessMoveSideEffects(app, new FakeRecord(movesCol, {}))).not.toThrow();
  });
});

describe('PocketHost hook registration', () => {
  const sandboxFor = (lib: any) => {
    const registered: Record<string, any[]> = { cron: [], afterCreate: [], afterUpdate: [], create: [] };
    const sandbox = {
      __hooks: '/hooks',
      require: () => lib,
      cronAdd: (...args: any[]) => registered.cron.push(args),
      onRecordAfterCreateSuccess: (...args: any[]) => registered.afterCreate.push(args),
      onRecordAfterUpdateSuccess: (...args: any[]) => registered.afterUpdate.push(args),
      onRecordCreate: (...args: any[]) => registered.create.push(args),
      $app: { marker: 'app' },
      console: { log: () => {}, warn: () => {}, error: () => {} }
    };
    return { sandbox, registered };
  };

  it('schedules the twice-daily maintenance cron and the hibernation catch-up on both new and updated records', () => {
    const calls: any[] = [];
    const lib = {
      runMaintenance: (...a: any[]) => calls.push(['run', ...a]),
      runIfOverdue: (...a: any[]) => {
        calls.push(['overdue', ...a]);
        throw new Error('boom');
      }
    };
    const { sandbox, registered } = sandboxFor(lib);
    vm.runInNewContext(cleanupSource, sandbox);

    const [name, schedule, cronFn] = registered.cron[0];
    expect(name).toBe('cleanup_stale_chess_sessions');
    expect(schedule).toBe('0 3,15 * * *');
    cronFn();
    expect(calls[0]).toEqual(['run', { marker: 'app' }, 'cron_hook']);

    // New-record creation covers brand-new games/tables/events/chat, in case nobody has started a
    // fresh game in a while to trigger the catch-up any other way.
    const [createHandler, ...createCollections] = registered.afterCreate[0];
    expect(createCollections).toEqual(['game_sessions', 'tbl_arcade_tables', 'tbl_arcade_events', 'tbl_chat_messages']);
    let createNextCalled = false;
    expect(() => createHandler({ next: () => { createNextCalled = true; }, app: { marker: 'tx' } })).not.toThrow();
    expect(createNextCalled).toBe(true);
    expect(calls[1]).toEqual(['overdue', { marker: 'tx' }, 'wake_hook', 12]);

    // Record *updates* cover ordinary gameplay with no new game involved at all: a chess move only
    // updates its existing session row, so this is the catch-up path that actually fires for it.
    const [updateHandler, ...updateCollections] = registered.afterUpdate[0];
    expect(updateCollections).toEqual(['game_sessions', 'tbl_arcade_tables']);
    let updateNextCalled = false;
    expect(() => updateHandler({ next: () => { updateNextCalled = true; }, app: { marker: 'tx2' } })).not.toThrow();
    expect(updateNextCalled).toBe(true);
    expect(calls[2]).toEqual(['overdue', { marker: 'tx2' }, 'wake_hook', 12]);
  });

  it('links each arcade event to its table before saving and records activity after', () => {
    const order: string[] = [];
    const lib = {
      attachArcadeEventToTable: () => order.push('attach'),
      recordArcadeTableActivity: () => {
        order.push('activity');
        throw new Error('soft failure');
      }
    };
    const { sandbox, registered } = sandboxFor(lib);
    vm.runInNewContext(tablesSource, sandbox);

    const [handler, collection] = registered.create[0];
    expect(collection).toBe('tbl_arcade_events');
    handler({ app: {}, record: {}, next: () => order.push('save') });
    expect(order).toEqual(['attach', 'save', 'activity']);
  });

  it('enforces chat rate limit, censors slurs, and links each chat message to its session or table before saving', () => {
    const order: string[] = [];
    const okLib = {
      enforceChatRateLimit: () => order.push('ratelimit'),
      censorChatMessageSlurs: () => order.push('censor'),
      attachChatMessageToSessionOrTable: () => order.push('attach')
    };
    const { sandbox, registered } = sandboxFor(okLib);
    vm.runInNewContext(tablesSource, sandbox);

    const [handler, collection] = registered.create[1];
    expect(collection).toBe('tbl_chat_messages');
    handler({ app: {}, record: {}, next: () => order.push('save') });
    expect(order).toEqual(['ratelimit', 'censor', 'attach', 'save']);

    const failingLib = {
      enforceChatRateLimit: () => {},
      censorChatMessageSlurs: () => { throw new Error('censor failed'); },
      attachChatMessageToSessionOrTable: () => { throw new Error('attach failed'); }
    };
    const { sandbox: failingSandbox, registered: failingRegistered } = sandboxFor(failingLib);
    vm.runInNewContext(tablesSource, failingSandbox);
    let saved = false;
    expect(() => failingRegistered.create[1][0]({ app: {}, record: {}, next: () => { saved = true; } })).not.toThrow();
    expect(saved).toBe(true);
  });

  it('initializes chess session clocks on creation and fans out timed game_moves with increments and flag detection', () => {
    const lib = loadLib();
    const app = createApp(fullSchema());

    // 1. Hook registration on game_sessions & game_moves
    const hookOrder: string[] = [];
    const mockHookLib = {
      initializeChessSessionClock: () => hookOrder.push('init_clock'),
      recordChessMoveSideEffects: () => {
        hookOrder.push('fanout');
        throw new Error('soft chess fanout failure');
      }
    };
    const { sandbox, registered } = sandboxFor(mockHookLib);
    vm.runInNewContext(tablesSource, sandbox);

    const [sessHandler, sessCollection] = registered.create[2];
    expect(sessCollection).toBe('game_sessions');
    sessHandler({ app: {}, record: {}, next: () => hookOrder.push('save_sess') });
    expect(hookOrder).toEqual(['init_clock', 'save_sess']);

    const [moveHandler, moveCollection] = registered.create[3];
    expect(moveCollection).toBe('game_moves');
    expect(() => moveHandler({ app: {}, record: {}, next: () => hookOrder.push('save_move') })).not.toThrow();
    expect(hookOrder).toEqual(['init_clock', 'save_sess', 'save_move', 'fanout']);

    // Soft error tolerance in initializeChessSessionClock hook wrapper
    const throwingSessSandbox = sandboxFor({
      initializeChessSessionClock: () => { throw new Error('clock init err'); }
    });
    vm.runInNewContext(tablesSource, throwingSessSandbox.sandbox);
    let sessSaved = false;
    expect(() => throwingSessSandbox.registered.create[2][0]({ app: {}, record: {}, next: () => { sessSaved = true; } })).not.toThrow();
    expect(sessSaved).toBe(true);

    // 2. Real initializeChessSessionClock + timed recordChessMoveSideEffects
    const timedSess = app.insert('game_sessions', {
      id: 'sess_timed',
      session_code: 'SANCT-TIME',
      mode: 'INVALID_MODE',
      timer_rule: 'blitz_3_2',
      ply: 0
    });
    lib.initializeChessSessionClock(timedSess);
    expect(timedSess.data.mode).toBe('live');
    expect(timedSess.data.timer_rule).toBe('blitz_3_2');
    expect(timedSess.data.white_time_ms).toBe(180_000);
    expect(timedSess.data.black_time_ms).toBe(180_000);
    expect(timedSess.data.turn_started_at_ms).toBe(0);

    const untimedSess = app.insert('game_sessions', {
      id: 'sess_untimed',
      session_code: 'SANCT-FREE',
      mode: 'minimax',
      timer_rule: 'unknown',
      white_time_ms: 999
    });
    lib.initializeChessSessionClock(untimedSess);
    expect(untimedSess.data.mode).toBe('minimax');
    expect(untimedSess.data.timer_rule).toBe('none');
    expect(untimedSess.data.white_time_ms).toBe(0);

    // Move 1 arms Black's clock
    const m1 = app.insert('game_moves', {
      session: 'sess_timed',
      ply: 1,
      color: 'w',
      from_sq: 'e2',
      to_sq: 'e4',
      san: 'e4',
      fen_after: 'fen1'
    });
    lib.recordChessMoveSideEffects(app, m1);
    expect(timedSess.data.turn_started_at_ms).toBeGreaterThan(0);

    // Move 2 by Black after 4s -> 180_000 - 4_000 + 2_000 = 178_000 (+/- a few ms of wall clock)
    timedSess.data.turn_started_at_ms = Date.now() - 4_000;
    const m2 = app.insert('game_moves', {
      session: 'sess_timed',
      ply: 2,
      color: 'b',
      from_sq: 'e7',
      to_sq: 'e5',
      san: 'e5',
      fen_after: 'fen2'
    });
    lib.recordChessMoveSideEffects(app, m2);
    expect(timedSess.data.black_time_ms).toBeGreaterThan(177_500);
    expect(timedSess.data.black_time_ms).toBeLessThanOrEqual(178_000);

    // Move 3 arrives AFTER White's 180s bank expired -> server emits game_over timeout!
    timedSess.data.turn_started_at_ms = Date.now() - 200_000;
    const m3 = app.insert('game_moves', {
      session: 'sess_timed',
      ply: 3,
      color: 'w',
      from_sq: 'g1',
      to_sq: 'f3',
      san: 'Nf3',
      fen_after: 'fen3'
    });
    lib.recordChessMoveSideEffects(app, m3);
    expect(timedSess.data.status).toBe('completed');
    expect(timedSess.data.termination_reason).toBe('timeout');
    expect(timedSess.data.winner).toBe('b');
    expect(timedSess.data.white_time_ms).toBe(0);
    const events = app.rows.get('session_events');
    expect(events[events.length - 1].data.event_type).toBe('game_over');
  });
});
