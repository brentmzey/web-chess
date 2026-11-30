-- ============================================================================
-- Sanctuary Chess: Real-Time Multiplayer & SSE Database Schema
-- Canonical Schema with Strict Referential Integrity, Foreign Keys & Indices
-- ============================================================================

PRAGMA foreign_keys = ON;

-- 1. Game Sessions Table
CREATE TABLE IF NOT EXISTS game_sessions (
    id TEXT PRIMARY KEY,
    session_code TEXT NOT NULL UNIQUE,
    white_participant_id TEXT,
    black_participant_id TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (
        status IN (
            'pending',
            'active',
            'check',
            'checkmate',
            'stalemate',
            'draw_agreement',
            'resigned',
            'timeout',
            'abandoned'
        )
    ),
    current_fen TEXT NOT NULL DEFAULT 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    turn TEXT NOT NULL DEFAULT 'w' CHECK (turn IN ('w', 'b')),
    move_count INTEGER NOT NULL DEFAULT 0,
    mode TEXT NOT NULL DEFAULT 'live' CHECK (
        mode IN ('pass-and-play', 'minimax', 'micro-neural', 'gemini-nano', 'live')
    ),
    timer_rule TEXT NOT NULL DEFAULT 'none' CHECK (
        timer_rule IN (
            'none',
            'bullet_1_0',
            'bullet_2_1',
            'blitz_3_0',
            'blitz_3_2',
            'blitz_5_0',
            'blitz_5_3',
            'rapid_10_0',
            'rapid_15_10',
            'classical_30_0'
        )
    ),
    theme TEXT NOT NULL DEFAULT 'gothic-basilica',
    allow_undo INTEGER NOT NULL DEFAULT 0 CHECK (allow_undo IN (0, 1)),
    time_control_initial_sec INTEGER,
    time_control_increment_sec INTEGER NOT NULL DEFAULT 0,
    white_time_remaining_ms INTEGER,
    black_time_remaining_ms INTEGER,
    turn_started_at_ms INTEGER NOT NULL DEFAULT 0,
    winner TEXT CHECK (winner IN ('w', 'b', 'draw')),
    termination_reason TEXT NOT NULL DEFAULT '',
    do_not_delete INTEGER NOT NULL DEFAULT 0 CHECK (do_not_delete IN (0, 1)),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    ended_at INTEGER
);

-- 2. Session Participants Table (Cross-Reference between Sessions and Users/Clients)
CREATE TABLE IF NOT EXISTS session_participants (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('white', 'black', 'spectator')),
    display_name TEXT NOT NULL,
    is_connected INTEGER NOT NULL DEFAULT 1 CHECK (is_connected IN (0, 1)),
    last_heartbeat_at INTEGER NOT NULL,
    connected_at INTEGER NOT NULL,
    disconnected_at INTEGER
);

-- 3. Session Bearer Tokens (Cross-Reference for Authenticated Moves & Actions)
-- Raw token is never stored; only SHA-256 hash is persisted
CREATE TABLE IF NOT EXISTS session_tokens (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
    participant_id TEXT NOT NULL REFERENCES session_participants(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL CHECK (role IN ('white', 'black', 'spectator')),
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
);

-- 4. Game Moves Table (Strictly sequential ply history)
CREATE TABLE IF NOT EXISTS game_moves (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
    participant_id TEXT REFERENCES session_participants(id) ON DELETE SET NULL,
    move_number INTEGER NOT NULL,
    ply INTEGER NOT NULL,
    color TEXT NOT NULL CHECK (color IN ('w', 'b')),
    san TEXT NOT NULL,
    uci TEXT NOT NULL,
    fen_before TEXT NOT NULL,
    fen_after TEXT NOT NULL,
    time_taken_ms INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    CONSTRAINT uq_game_moves_session_ply UNIQUE (session_id, ply)
);

-- 5. Session Events Log (Sequential append-only log for SSE delivery & catch-up replay)
CREATE TABLE IF NOT EXISTS session_events (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
    event_seq INTEGER NOT NULL,
    event_type TEXT NOT NULL CHECK (
        event_type IN (
            'session_created',
            'player_joined',
            'player_left',
            'player_heartbeat',
            'move_made',
            'theme_changed',
            'draw_offered',
            'draw_accepted',
            'draw_declined',
            'resigned',
            'game_over',
            'chat_message'
        )
    ),
    payload_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    CONSTRAINT uq_session_events_session_seq UNIQUE (session_id, event_seq)
);

-- 6. Audit Cleanup Logs Table (Hungarian prefix notation & optimized observability)
CREATE TABLE IF NOT EXISTS tbl_audit_cleanup_logs (
    id TEXT PRIMARY KEY,
    txt_trace_id TEXT NOT NULL UNIQUE,
    txt_trigger_source TEXT NOT NULL CHECK (txt_trigger_source IN ('cron_hook', 'cli_manual', 'api_maintenance')),
    int_deleted_sessions INTEGER NOT NULL,
    txt_cutoff_timestamp TEXT NOT NULL,
    txt_pruned_codes_json TEXT NOT NULL,
    int_duration_ms INTEGER NOT NULL,
    bln_success INTEGER NOT NULL CHECK (bln_success IN (0, 1)),
    txt_error_message TEXT,
    created_at INTEGER NOT NULL
);

-- 7. Partitioned Audit Cleanup History Table (Long-term historical archive)
CREATE TABLE IF NOT EXISTS tbl_audit_cleanup_logs_history (
    id TEXT PRIMARY KEY,
    txt_trace_id TEXT NOT NULL UNIQUE,
    txt_trigger_source TEXT NOT NULL CHECK (txt_trigger_source IN ('cron_hook', 'cli_manual', 'api_maintenance')),
    int_deleted_sessions INTEGER NOT NULL,
    txt_cutoff_timestamp TEXT NOT NULL,
    txt_pruned_codes_json TEXT NOT NULL,
    int_duration_ms INTEGER NOT NULL,
    bln_success INTEGER NOT NULL CHECK (bln_success IN (0, 1)),
    txt_error_message TEXT,
    created_at INTEGER NOT NULL
);

-- 8. Archived Game Snapshots Table (Compact, indexed recovery record of wiped sessions)
CREATE TABLE IF NOT EXISTS tbl_archived_game_snapshots (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL UNIQUE,
    txt_final_fen TEXT NOT NULL,
    txt_white_player TEXT,
    txt_black_player TEXT,
    txt_winner TEXT,
    txt_status TEXT NOT NULL,
    int_total_plies INTEGER,
    txt_pgn TEXT,
    json_snapshot_payload TEXT,
    txt_pruned_reason TEXT,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0 CHECK (bln_do_not_delete IN (0, 1)),
    created_at INTEGER NOT NULL
);

-- 9. Partitioned Archived Game Snapshots History Table (Cold storage for old snapshots)
CREATE TABLE IF NOT EXISTS tbl_archived_game_snapshots_history (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL,
    txt_final_fen TEXT NOT NULL,
    txt_white_player TEXT,
    txt_black_player TEXT,
    txt_winner TEXT,
    txt_status TEXT NOT NULL,
    int_total_plies INTEGER,
    txt_pgn TEXT,
    json_snapshot_payload TEXT,
    txt_pruned_reason TEXT,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0 CHECK (bln_do_not_delete IN (0, 1)),
    created_at INTEGER NOT NULL
);

-- 10. Live Chat Messages Table (Hungarian Prefix & Universal Live Session Chat)
CREATE TABLE IF NOT EXISTS tbl_chat_messages (
    id TEXT PRIMARY KEY,
    session_id TEXT REFERENCES game_sessions(id) ON DELETE CASCADE,
    txt_session_code TEXT NOT NULL,
    txt_sender_id TEXT NOT NULL,
    txt_sender_name TEXT NOT NULL,
    txt_sender_role TEXT NOT NULL,
    txt_message TEXT NOT NULL,
    int_created_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
);

-- ============================================================================
-- Indices for High-Throughput Relational Queries, Lookups and Joins
-- ============================================================================

-- Game Sessions Indices
CREATE UNIQUE INDEX IF NOT EXISTS uq_game_sessions_code ON game_sessions(session_code);
CREATE INDEX IF NOT EXISTS ix_game_sessions_status ON game_sessions(status);
CREATE INDEX IF NOT EXISTS ix_game_sessions_updated ON game_sessions(updated_at DESC);
CREATE INDEX IF NOT EXISTS ix_game_sessions_do_not_delete ON game_sessions(do_not_delete);

-- Session Participants Indices & Partial Unique Constraints
CREATE INDEX IF NOT EXISTS ix_session_participants_session ON session_participants(session_id);
CREATE INDEX IF NOT EXISTS ix_session_participants_user ON session_participants(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_session_participants_active_role ON session_participants(session_id, role) WHERE role IN ('white', 'black');

-- Session Tokens Indices
CREATE UNIQUE INDEX IF NOT EXISTS uq_session_tokens_hash ON session_tokens(token_hash);
CREATE INDEX IF NOT EXISTS ix_session_tokens_participant ON session_tokens(participant_id);
CREATE INDEX IF NOT EXISTS ix_session_tokens_expires ON session_tokens(expires_at);

-- Game Moves Indices
CREATE UNIQUE INDEX IF NOT EXISTS uq_game_moves_session_ply ON game_moves(session_id, ply);
CREATE INDEX IF NOT EXISTS ix_game_moves_session ON game_moves(session_id);
CREATE INDEX IF NOT EXISTS ix_game_moves_participant ON game_moves(participant_id);

-- Session Events Indices (Optimized for SSE Last-Event-ID replay)
CREATE UNIQUE INDEX IF NOT EXISTS uq_session_events_session_seq ON session_events(session_id, event_seq);
CREATE INDEX IF NOT EXISTS ix_session_events_session_type ON session_events(session_id, event_type);
CREATE INDEX IF NOT EXISTS ix_session_events_created ON session_events(created_at);

-- Audit Cleanup Logs Indices
CREATE UNIQUE INDEX IF NOT EXISTS uq_tbl_audit_trace ON tbl_audit_cleanup_logs(txt_trace_id);
CREATE INDEX IF NOT EXISTS ix_tbl_audit_created ON tbl_audit_cleanup_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS ix_tbl_audit_source ON tbl_audit_cleanup_logs(txt_trigger_source);

-- Partitioned Audit History Indices
CREATE UNIQUE INDEX IF NOT EXISTS uq_tbl_audit_hist_trace ON tbl_audit_cleanup_logs_history(txt_trace_id);
CREATE INDEX IF NOT EXISTS ix_tbl_audit_hist_created ON tbl_audit_cleanup_logs_history(created_at DESC);
CREATE INDEX IF NOT EXISTS ix_tbl_audit_hist_source ON tbl_audit_cleanup_logs_history(txt_trigger_source);

-- Archived Game Snapshots Indices (Fast lookup and recovery)
CREATE UNIQUE INDEX IF NOT EXISTS uq_tbl_arch_code ON tbl_archived_game_snapshots(txt_session_code);
CREATE INDEX IF NOT EXISTS ix_tbl_arch_white ON tbl_archived_game_snapshots(txt_white_player);
CREATE INDEX IF NOT EXISTS ix_tbl_arch_black ON tbl_archived_game_snapshots(txt_black_player);
CREATE INDEX IF NOT EXISTS ix_tbl_arch_created ON tbl_archived_game_snapshots(created_at DESC);

-- Partitioned Archived Snapshots History Indices
CREATE INDEX IF NOT EXISTS ix_tbl_arch_hist_code ON tbl_archived_game_snapshots_history(txt_session_code);
CREATE INDEX IF NOT EXISTS ix_tbl_arch_hist_created ON tbl_archived_game_snapshots_history(created_at DESC);

-- Live Chat Messages Indices (Optimized for fast session chat retrieval & sorting)
CREATE INDEX IF NOT EXISTS ix_chat_session_code ON tbl_chat_messages(txt_session_code, created_at);
CREATE INDEX IF NOT EXISTS ix_chat_session_id ON tbl_chat_messages(session_id);
CREATE INDEX IF NOT EXISTS ix_chat_created_at ON tbl_chat_messages(created_at);

-- ============================================================================
-- Configuration & System Control Master Tables (Hungarian Prefix Notation)
-- ============================================================================

CREATE TABLE IF NOT EXISTS tbl_cfg_arcade_games (
    id TEXT PRIMARY KEY,
    txt_game_key TEXT NOT NULL UNIQUE,
    txt_title TEXT NOT NULL,
    txt_real_life_name TEXT NOT NULL,
    txt_prefix TEXT NOT NULL,
    txt_category TEXT NOT NULL,
    txt_summary TEXT NOT NULL,
    txt_objective TEXT NOT NULL,
    json_key_rules TEXT NOT NULL,
    txt_official_url TEXT NOT NULL,
    txt_url_label TEXT NOT NULL,
    int_min_players INTEGER NOT NULL,
    int_max_players INTEGER NOT NULL,
    int_sort_order INTEGER NOT NULL,
    bln_is_active INTEGER NOT NULL DEFAULT 1,
    bln_is_maintenance INTEGER NOT NULL DEFAULT 0,
    txt_badge_text TEXT NOT NULL,
    txt_badge_color TEXT NOT NULL,
    txt_theme_color TEXT NOT NULL,
    json_layout_config TEXT,
    int_version INTEGER NOT NULL DEFAULT 1,
    txt_updated_by TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_cfg_game_active ON tbl_cfg_arcade_games(bln_is_active, int_sort_order);

CREATE TABLE IF NOT EXISTS tbl_cfg_system_controls (
    id TEXT PRIMARY KEY,
    txt_config_key TEXT NOT NULL UNIQUE,
    txt_category TEXT NOT NULL,
    txt_label TEXT NOT NULL,
    txt_description TEXT,
    txt_val_type TEXT NOT NULL CHECK (txt_val_type IN ('string', 'number', 'boolean', 'json')),
    txt_val_string TEXT,
    dec_val_number REAL,
    bln_val_boolean INTEGER,
    json_val_payload TEXT,
    bln_is_active INTEGER NOT NULL DEFAULT 1,
    int_version INTEGER NOT NULL DEFAULT 1,
    txt_updated_by TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_cfg_sys_category ON tbl_cfg_system_controls(txt_category, bln_is_active);

CREATE TABLE IF NOT EXISTS tbl_audit_config_history (
    id TEXT PRIMARY KEY,
    txt_audit_id TEXT NOT NULL,
    txt_target_table TEXT NOT NULL,
    txt_record_key TEXT NOT NULL,
    txt_action TEXT NOT NULL CHECK (txt_action IN ('CREATE', 'UPDATE', 'DELETE', 'MIGRATE', 'SYNC', 'PURGE')),
    json_previous_state TEXT,
    json_new_state TEXT,
    txt_performed_by TEXT NOT NULL,
    txt_change_reason TEXT,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_audit_cfg_target ON tbl_audit_config_history(txt_target_table, txt_record_key);
CREATE INDEX IF NOT EXISTS ix_audit_cfg_action ON tbl_audit_config_history(txt_action);
CREATE INDEX IF NOT EXISTS ix_audit_cfg_cleanup ON tbl_audit_config_history(bln_do_not_delete, updated_at);

CREATE TABLE IF NOT EXISTS tbl_archived_cfg_snapshots (
    id TEXT PRIMARY KEY,
    txt_snapshot_label TEXT NOT NULL,
    int_total_configs INTEGER NOT NULL,
    json_games_payload TEXT NOT NULL,
    json_controls_payload TEXT NOT NULL,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_snap_cfg_label ON tbl_archived_cfg_snapshots(txt_snapshot_label);
CREATE INDEX IF NOT EXISTS ix_snap_cfg_cleanup ON tbl_archived_cfg_snapshots(bln_do_not_delete, updated_at);

