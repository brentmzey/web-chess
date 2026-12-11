-- Multi-Game Sanctuary Arcade SQL Schema
-- Dedicated Hungarian-prefixed tables for Blackjack, Avalon/Resistance, Uno, and Phase 10

-- ============================================================================
-- 1. GOTHIC BLACKJACK TABLES
-- ============================================================================
CREATE TABLE IF NOT EXISTS tbl_bjk_sessions (
    id TEXT PRIMARY KEY,
    session_code TEXT NOT NULL UNIQUE,
    dealer_cards_json TEXT,
    dealer_total INTEGER,
    status TEXT NOT NULL CHECK (status IN ('betting', 'player_turn', 'dealer_turn', 'settled')),
    min_bet REAL NOT NULL DEFAULT 5,
    max_bet REAL NOT NULL DEFAULT 500,
    deck_shoe_count INTEGER NOT NULL DEFAULT 6,
    do_not_delete INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_bjk_session_code ON tbl_bjk_sessions (session_code);
CREATE INDEX IF NOT EXISTS idx_bjk_status ON tbl_bjk_sessions (status);
CREATE INDEX IF NOT EXISTS idx_bjk_do_not_delete ON tbl_bjk_sessions (do_not_delete);
CREATE INDEX IF NOT EXISTS idx_bjk_updated_at ON tbl_bjk_sessions (updated_at);

CREATE TABLE IF NOT EXISTS tbl_bjk_hands (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    player_id TEXT NOT NULL,
    player_name TEXT NOT NULL,
    cards_json TEXT NOT NULL,
    bet_amount REAL NOT NULL,
    hand_total INTEGER NOT NULL,
    status TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_bjk_sessions (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_bjk_hand_session ON tbl_bjk_hands (session_id);

CREATE TABLE IF NOT EXISTS tbl_bjk_seats (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    seat_number INTEGER NOT NULL,
    player_id TEXT NOT NULL,
    player_name TEXT NOT NULL,
    is_bot INTEGER NOT NULL DEFAULT 1,
    bot_model TEXT,
    chip_bank REAL NOT NULL DEFAULT 500,
    current_bet REAL NOT NULL DEFAULT 25,
    cards_json TEXT,
    hand_total INTEGER DEFAULT 0,
    hand_status TEXT NOT NULL DEFAULT 'waiting',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_bjk_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, seat_number)
);

CREATE INDEX IF NOT EXISTS idx_bjk_seats_session ON tbl_bjk_seats (session_id);
CREATE INDEX IF NOT EXISTS idx_bjk_seats_is_bot ON tbl_bjk_seats (is_bot);

CREATE TABLE IF NOT EXISTS tbl_bjk_moves (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    seat_number INTEGER NOT NULL,
    round_number INTEGER NOT NULL,
    action TEXT NOT NULL,
    card_json TEXT,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_bjk_sessions (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_bjk_moves_session ON tbl_bjk_moves (session_id);

CREATE TABLE IF NOT EXISTS tbl_bjk_events (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    event_seq INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_bjk_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, event_seq)
);

CREATE INDEX IF NOT EXISTS idx_bjk_events_session ON tbl_bjk_events (session_id);
CREATE INDEX IF NOT EXISTS idx_bjk_events_seq ON tbl_bjk_events (session_id, event_seq);

CREATE TABLE IF NOT EXISTS tbl_archived_bjk_snapshots (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL UNIQUE,
    txt_outcome TEXT,
    int_total_hands INTEGER NOT NULL,
    int_dealer_total INTEGER,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tbl_archived_bjk_snapshots_history (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL,
    txt_outcome TEXT,
    int_total_hands INTEGER NOT NULL,
    int_dealer_total INTEGER,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

-- ============================================================================
-- 2. THE RESISTANCE: AVALON TABLES
-- ============================================================================
CREATE TABLE IF NOT EXISTS tbl_res_sessions (
    id TEXT PRIMARY KEY,
    session_code TEXT NOT NULL UNIQUE,
    player_count INTEGER NOT NULL,
    current_mission INTEGER NOT NULL DEFAULT 1,
    failed_proposals INTEGER NOT NULL DEFAULT 0,
    leader_id TEXT,
    winner TEXT CHECK (winner IN ('good', 'evil')),
    status TEXT NOT NULL CHECK (status IN ('lobby', 'team_building', 'team_voting', 'questing', 'assassination', 'concluded')),
    do_not_delete INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_res_session_code ON tbl_res_sessions (session_code);
CREATE INDEX IF NOT EXISTS idx_res_status ON tbl_res_sessions (status);
CREATE INDEX IF NOT EXISTS idx_res_do_not_delete ON tbl_res_sessions (do_not_delete);
CREATE INDEX IF NOT EXISTS idx_res_updated_at ON tbl_res_sessions (updated_at);

CREATE TABLE IF NOT EXISTS tbl_res_missions (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    mission_number INTEGER NOT NULL,
    team_size INTEGER NOT NULL,
    fails_required INTEGER NOT NULL DEFAULT 1,
    outcome TEXT CHECK (outcome IN ('success', 'fail')),
    fail_count INTEGER DEFAULT 0,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_res_sessions (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_res_mission_session ON tbl_res_missions (session_id);

CREATE TABLE IF NOT EXISTS tbl_res_seats (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    seat_number INTEGER NOT NULL,
    player_id TEXT NOT NULL,
    player_name TEXT NOT NULL,
    is_bot INTEGER NOT NULL DEFAULT 1,
    bot_model TEXT,
    role TEXT NOT NULL DEFAULT 'Loyal Servant of Arthur',
    allegiance TEXT NOT NULL DEFAULT 'good',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_res_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, seat_number)
);

CREATE INDEX IF NOT EXISTS idx_res_seats_session ON tbl_res_seats (session_id);

CREATE TABLE IF NOT EXISTS tbl_res_events (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    event_seq INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_res_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, event_seq)
);

CREATE INDEX IF NOT EXISTS idx_res_events_session ON tbl_res_events (session_id);

CREATE TABLE IF NOT EXISTS tbl_archived_res_snapshots (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL UNIQUE,
    txt_winner TEXT,
    int_player_count INTEGER NOT NULL,
    int_missions_passed INTEGER NOT NULL,
    int_missions_failed INTEGER NOT NULL,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tbl_archived_res_snapshots_history (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL,
    txt_winner TEXT,
    int_player_count INTEGER NOT NULL,
    int_missions_passed INTEGER NOT NULL,
    int_missions_failed INTEGER NOT NULL,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

-- ============================================================================
-- 3. CARDINAL UNO TABLES
-- ============================================================================
CREATE TABLE IF NOT EXISTS tbl_uno_sessions (
    id TEXT PRIMARY KEY,
    session_code TEXT NOT NULL UNIQUE,
    current_color TEXT NOT NULL CHECK (current_color IN ('red', 'blue', 'green', 'yellow')),
    top_card_json TEXT NOT NULL,
    turn_direction INTEGER NOT NULL DEFAULT 1,
    draw_pile_count INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('lobby', 'playing', 'concluded')),
    winner_name TEXT,
    do_not_delete INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_uno_session_code ON tbl_uno_sessions (session_code);
CREATE INDEX IF NOT EXISTS idx_uno_do_not_delete ON tbl_uno_sessions (do_not_delete);

CREATE TABLE IF NOT EXISTS tbl_uno_seats (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    seat_number INTEGER NOT NULL,
    player_id TEXT NOT NULL,
    player_name TEXT NOT NULL,
    is_bot INTEGER NOT NULL DEFAULT 1,
    bot_model TEXT,
    card_count INTEGER NOT NULL DEFAULT 7,
    cards_json TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_uno_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, seat_number)
);

CREATE INDEX IF NOT EXISTS idx_uno_seats_session ON tbl_uno_seats (session_id);

CREATE TABLE IF NOT EXISTS tbl_uno_events (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    event_seq INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_uno_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, event_seq)
);

CREATE INDEX IF NOT EXISTS idx_uno_events_session ON tbl_uno_events (session_id);

CREATE TABLE IF NOT EXISTS tbl_archived_uno_snapshots (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL UNIQUE,
    txt_winner_name TEXT,
    int_total_turns INTEGER NOT NULL,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tbl_archived_uno_snapshots_history (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL,
    txt_winner_name TEXT,
    int_total_turns INTEGER NOT NULL,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

-- ============================================================================
-- 4. TEN RITES (PHASE 10) TABLES
-- ============================================================================
CREATE TABLE IF NOT EXISTS tbl_p10_sessions (
    id TEXT PRIMARY KEY,
    session_code TEXT NOT NULL UNIQUE,
    current_round INTEGER NOT NULL DEFAULT 1,
    top_discard_json TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('lobby', 'playing', 'round_ended', 'concluded')),
    winner_name TEXT,
    do_not_delete INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_p10_session_code ON tbl_p10_sessions (session_code);
CREATE INDEX IF NOT EXISTS idx_p10_do_not_delete ON tbl_p10_sessions (do_not_delete);

CREATE TABLE IF NOT EXISTS tbl_p10_seats (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    seat_number INTEGER NOT NULL,
    player_id TEXT NOT NULL,
    player_name TEXT NOT NULL,
    is_bot INTEGER NOT NULL DEFAULT 1,
    bot_model TEXT,
    current_phase INTEGER NOT NULL DEFAULT 1,
    phase_completed INTEGER NOT NULL DEFAULT 0,
    score INTEGER NOT NULL DEFAULT 0,
    cards_json TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_p10_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, seat_number)
);

CREATE INDEX IF NOT EXISTS idx_p10_seats_session ON tbl_p10_seats (session_id);

CREATE TABLE IF NOT EXISTS tbl_p10_events (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    event_seq INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_p10_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, event_seq)
);

CREATE INDEX IF NOT EXISTS idx_p10_events_session ON tbl_p10_events (session_id);

CREATE TABLE IF NOT EXISTS tbl_archived_p10_snapshots (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL UNIQUE,
    txt_winner_name TEXT,
    int_winning_phase INTEGER NOT NULL,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tbl_archived_p10_snapshots_history (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL,
    txt_winner_name TEXT,
    int_winning_phase INTEGER NOT NULL,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

-- ============================================================================
-- 5. CATHEDRAL POKER TABLES
-- ============================================================================
CREATE TABLE IF NOT EXISTS tbl_pok_sessions (
    id TEXT PRIMARY KEY,
    session_code TEXT NOT NULL UNIQUE,
    variant TEXT NOT NULL DEFAULT 'texas-holdem',
    status TEXT NOT NULL CHECK (status IN ('lobby', 'pre-flop', 'flop', 'turn', 'river', 'showdown', 'settled')),
    pot REAL NOT NULL DEFAULT 0,
    current_bet REAL NOT NULL DEFAULT 0,
    small_blind REAL NOT NULL DEFAULT 10,
    big_blind REAL NOT NULL DEFAULT 20,
    dealer_seat INTEGER NOT NULL DEFAULT 1,
    do_not_delete INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pok_session_code ON tbl_pok_sessions (session_code);
CREATE INDEX IF NOT EXISTS idx_pok_status ON tbl_pok_sessions (status);
CREATE INDEX IF NOT EXISTS idx_pok_do_not_delete ON tbl_pok_sessions (do_not_delete);

CREATE TABLE IF NOT EXISTS tbl_pok_seats (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    seat_number INTEGER NOT NULL,
    player_id TEXT NOT NULL,
    player_name TEXT NOT NULL,
    is_bot INTEGER NOT NULL DEFAULT 1,
    bot_model TEXT,
    chips REAL NOT NULL DEFAULT 1000,
    current_bet REAL NOT NULL DEFAULT 0,
    folded INTEGER NOT NULL DEFAULT 0,
    is_all_in INTEGER NOT NULL DEFAULT 0,
    cards_json TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_pok_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, seat_number)
);

CREATE INDEX IF NOT EXISTS idx_pok_seats_session ON tbl_pok_seats (session_id);

CREATE TABLE IF NOT EXISTS tbl_pok_moves (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    seat_number INTEGER NOT NULL,
    stage TEXT NOT NULL,
    action TEXT NOT NULL,
    amount REAL NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_pok_sessions (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_pok_moves_session ON tbl_pok_moves (session_id);

CREATE TABLE IF NOT EXISTS tbl_pok_events (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    event_seq INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_pok_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, event_seq)
);

CREATE INDEX IF NOT EXISTS idx_pok_events_session ON tbl_pok_events (session_id);

CREATE TABLE IF NOT EXISTS tbl_archived_pok_snapshots (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL UNIQUE,
    txt_winner_name TEXT,
    txt_variant TEXT NOT NULL,
    int_final_pot REAL NOT NULL,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tbl_archived_pok_snapshots_history (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL,
    txt_winner_name TEXT,
    txt_variant TEXT NOT NULL,
    int_final_pot REAL NOT NULL,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

-- ============================================================================
-- 6. SACRED SKIP-BO TABLES
-- ============================================================================
CREATE TABLE IF NOT EXISTS tbl_skp_sessions (
    id TEXT PRIMARY KEY,
    session_code TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL,
    stockpile_size INTEGER NOT NULL DEFAULT 15,
    current_turn_index INTEGER NOT NULL DEFAULT 0,
    building_piles_json TEXT NOT NULL,
    do_not_delete INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_skp_session_code ON tbl_skp_sessions (session_code);
CREATE INDEX IF NOT EXISTS idx_skp_do_not_delete ON tbl_skp_sessions (do_not_delete);

CREATE TABLE IF NOT EXISTS tbl_skp_seats (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    seat_number INTEGER NOT NULL,
    player_id TEXT NOT NULL,
    player_name TEXT NOT NULL,
    is_bot INTEGER NOT NULL DEFAULT 0,
    stockpile_remaining INTEGER NOT NULL,
    hand_count INTEGER NOT NULL,
    discard_piles_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_skp_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, seat_number)
);

CREATE INDEX IF NOT EXISTS idx_skp_seats_session ON tbl_skp_seats (session_id);

CREATE TABLE IF NOT EXISTS tbl_skp_moves (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    seat_number INTEGER NOT NULL,
    action_type TEXT NOT NULL,
    source TEXT NOT NULL,
    target_pile INTEGER NOT NULL,
    card_value INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_skp_sessions (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_skp_moves_session ON tbl_skp_moves (session_id);

CREATE TABLE IF NOT EXISTS tbl_skp_events (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    event_seq INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_skp_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, event_seq)
);

CREATE INDEX IF NOT EXISTS idx_skp_events_session ON tbl_skp_events (session_id);

CREATE TABLE IF NOT EXISTS tbl_archived_skp_snapshots (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL UNIQUE,
    txt_winner_name TEXT,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tbl_archived_skp_snapshots_history (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL,
    txt_winner_name TEXT,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

-- ============================================================================
-- 7. SACRED GEOMETRY SET TABLES (GF(3)^4 FINITE GEOMETRY)
-- ============================================================================
CREATE TABLE IF NOT EXISTS tbl_set_sessions (
    id TEXT PRIMARY KEY,
    session_code TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL CHECK (status IN ('lobby', 'playing', 'concluded')),
    deck_remaining INTEGER NOT NULL DEFAULT 69,
    claimed_sets_count INTEGER NOT NULL DEFAULT 0,
    table_cards_json TEXT NOT NULL,
    winner_name TEXT,
    do_not_delete INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_set_session_code ON tbl_set_sessions (session_code);
CREATE INDEX IF NOT EXISTS idx_set_status ON tbl_set_sessions (status);
CREATE INDEX IF NOT EXISTS idx_set_do_not_delete ON tbl_set_sessions (do_not_delete);
CREATE INDEX IF NOT EXISTS idx_set_updated_at ON tbl_set_sessions (updated_at);

CREATE TABLE IF NOT EXISTS tbl_set_seats (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    seat_number INTEGER NOT NULL,
    player_id TEXT NOT NULL,
    player_name TEXT NOT NULL,
    is_bot INTEGER NOT NULL DEFAULT 1,
    bot_model TEXT,
    score INTEGER NOT NULL DEFAULT 0,
    sets_found INTEGER NOT NULL DEFAULT 0,
    penalties INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_set_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, seat_number)
);

CREATE INDEX IF NOT EXISTS idx_set_seats_session ON tbl_set_seats (session_id);

CREATE TABLE IF NOT EXISTS tbl_set_moves (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    seat_number INTEGER NOT NULL,
    action_type TEXT NOT NULL,
    cards_json TEXT NOT NULL,
    is_valid_set INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_set_sessions (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_set_moves_session ON tbl_set_moves (session_id);

CREATE TABLE IF NOT EXISTS tbl_set_events (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    event_seq INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_set_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, event_seq)
);

CREATE INDEX IF NOT EXISTS idx_set_events_session ON tbl_set_events (session_id);

CREATE TABLE IF NOT EXISTS tbl_archived_set_snapshots (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL UNIQUE,
    txt_winner_name TEXT,
    int_claimed_sets INTEGER NOT NULL DEFAULT 0,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_snap_set_code ON tbl_archived_set_snapshots (txt_session_code);
CREATE INDEX IF NOT EXISTS idx_snap_set_created ON tbl_archived_set_snapshots (created_at);

CREATE TABLE IF NOT EXISTS tbl_archived_set_snapshots_history (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL,
    txt_winner_name TEXT,
    int_claimed_sets INTEGER NOT NULL DEFAULT 0,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_hist_snap_set_code ON tbl_archived_set_snapshots_history (txt_session_code);
CREATE INDEX IF NOT EXISTS idx_hist_snap_set_created ON tbl_archived_set_snapshots_history (created_at);

-- ============================================================================
-- 8. CATHEDRAL SOLITAIRE TABLES (KLONDIKE PATIENCE & SPECTATOR OBSERVABILITY)
-- ============================================================================
CREATE TABLE IF NOT EXISTS tbl_sol_sessions (
    id TEXT PRIMARY KEY,
    session_code TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL CHECK (status IN ('playing', 'won', 'abandoned')),
    moves_count INTEGER NOT NULL DEFAULT 0,
    score INTEGER NOT NULL DEFAULT 0,
    tableau_json TEXT NOT NULL,
    foundations_json TEXT NOT NULL,
    stock_remaining INTEGER NOT NULL DEFAULT 24,
    waste_remaining INTEGER NOT NULL DEFAULT 0,
    winner_name TEXT,
    do_not_delete INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sol_session_code ON tbl_sol_sessions (session_code);
CREATE INDEX IF NOT EXISTS idx_sol_status ON tbl_sol_sessions (status);
CREATE INDEX IF NOT EXISTS idx_sol_do_not_delete ON tbl_sol_sessions (do_not_delete);
CREATE INDEX IF NOT EXISTS idx_sol_updated_at ON tbl_sol_sessions (updated_at);

CREATE TABLE IF NOT EXISTS tbl_sol_seats (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    seat_number INTEGER NOT NULL,
    player_id TEXT NOT NULL,
    player_name TEXT NOT NULL,
    is_spectator INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_sol_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, seat_number)
);

CREATE INDEX IF NOT EXISTS idx_sol_seats_session ON tbl_sol_seats (session_id);

CREATE TABLE IF NOT EXISTS tbl_sol_moves (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    move_seq INTEGER NOT NULL,
    action_type TEXT NOT NULL,
    source_pile TEXT NOT NULL,
    target_pile TEXT NOT NULL,
    cards_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_sol_sessions (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sol_moves_session ON tbl_sol_moves (session_id);

CREATE TABLE IF NOT EXISTS tbl_sol_events (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    event_seq INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_sol_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, event_seq)
);

CREATE INDEX IF NOT EXISTS idx_sol_events_session ON tbl_sol_events (session_id);

CREATE TABLE IF NOT EXISTS tbl_archived_sol_snapshots (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL UNIQUE,
    txt_player_name TEXT,
    int_score INTEGER NOT NULL DEFAULT 0,
    int_moves_count INTEGER NOT NULL DEFAULT 0,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_snap_sol_code ON tbl_archived_sol_snapshots (txt_session_code);
CREATE INDEX IF NOT EXISTS idx_snap_sol_created ON tbl_archived_sol_snapshots (created_at);

CREATE TABLE IF NOT EXISTS tbl_archived_sol_snapshots_history (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL,
    txt_player_name TEXT,
    int_score INTEGER NOT NULL DEFAULT 0,
    int_moves_count INTEGER NOT NULL DEFAULT 0,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_hist_snap_sol_code ON tbl_archived_sol_snapshots_history (txt_session_code);
CREATE INDEX IF NOT EXISTS idx_hist_snap_sol_created ON tbl_archived_sol_snapshots_history (created_at);

-- ============================================================================
-- 8B. WISCONSIN BAR DICE TABLES ("ACES" / HIGH MAN OUT & FINAL SHOWDOWN)
-- ============================================================================
CREATE TABLE IF NOT EXISTS tbl_bar_sessions (
    id TEXT PRIMARY KEY,
    session_code TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL CHECK (status IN ('elimination', 'tiebreaker', 'showdown', 'completed', 'abandoned')),
    round_number INTEGER NOT NULL DEFAULT 1,
    showdown_leg INTEGER NOT NULL DEFAULT 1,
    shake_limit INTEGER NOT NULL DEFAULT 3,
    loser_name TEXT,
    do_not_delete INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_bar_session_code ON tbl_bar_sessions (session_code);
CREATE INDEX IF NOT EXISTS idx_bar_status ON tbl_bar_sessions (status);
CREATE INDEX IF NOT EXISTS idx_bar_do_not_delete ON tbl_bar_sessions (do_not_delete);
CREATE INDEX IF NOT EXISTS idx_bar_updated_at ON tbl_bar_sessions (updated_at);

CREATE TABLE IF NOT EXISTS tbl_bar_seats (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    seat_number INTEGER NOT NULL,
    player_id TEXT NOT NULL,
    player_name TEXT NOT NULL,
    is_bot INTEGER NOT NULL DEFAULT 0,
    seat_status TEXT NOT NULL DEFAULT 'active',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_bar_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, seat_number)
);

CREATE INDEX IF NOT EXISTS idx_bar_seats_session ON tbl_bar_seats (session_id);

CREATE TABLE IF NOT EXISTS tbl_bar_moves (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    move_seq INTEGER NOT NULL,
    player_id TEXT NOT NULL,
    action_type TEXT NOT NULL,
    dice_json TEXT NOT NULL,
    score INTEGER NOT NULL DEFAULT 0,
    shakes_used INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_bar_sessions (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_bar_moves_session ON tbl_bar_moves (session_id);

CREATE TABLE IF NOT EXISTS tbl_bar_events (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    event_seq INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_bar_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, event_seq)
);

CREATE INDEX IF NOT EXISTS idx_bar_events_session ON tbl_bar_events (session_id);

CREATE TABLE IF NOT EXISTS tbl_archived_bar_snapshots (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL UNIQUE,
    txt_loser_name TEXT,
    int_total_rounds INTEGER NOT NULL DEFAULT 1,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_snap_bar_code ON tbl_archived_bar_snapshots (txt_session_code);
CREATE INDEX IF NOT EXISTS idx_snap_bar_created ON tbl_archived_bar_snapshots (created_at);

CREATE TABLE IF NOT EXISTS tbl_archived_bar_snapshots_history (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL,
    txt_loser_name TEXT,
    int_total_rounds INTEGER NOT NULL DEFAULT 1,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_hist_snap_bar_code ON tbl_archived_bar_snapshots_history (txt_session_code);
CREATE INDEX IF NOT EXISTS idx_hist_snap_bar_created ON tbl_archived_bar_snapshots_history (created_at);

-- ============================================================================
-- 8C. SANCTUARY MAHJONG TABLES (4-PLAYER TABLETOP & SHANGHAI SOLITAIRE)
-- ============================================================================
CREATE TABLE IF NOT EXISTS tbl_mahj_sessions (
    id TEXT PRIMARY KEY,
    session_code TEXT NOT NULL UNIQUE,
    mode TEXT NOT NULL DEFAULT 'tabletop' CHECK (mode IN ('tabletop', 'solitaire')),
    status TEXT NOT NULL DEFAULT 'playing',
    round_number INTEGER NOT NULL DEFAULT 1,
    wall_remaining INTEGER NOT NULL DEFAULT 83,
    winner_name TEXT,
    do_not_delete INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mahj_session_code ON tbl_mahj_sessions (session_code);
CREATE INDEX IF NOT EXISTS idx_mahj_status ON tbl_mahj_sessions (status);
CREATE INDEX IF NOT EXISTS idx_mahj_do_not_delete ON tbl_mahj_sessions (do_not_delete);
CREATE INDEX IF NOT EXISTS idx_mahj_updated_at ON tbl_mahj_sessions (updated_at);

CREATE TABLE IF NOT EXISTS tbl_mahj_seats (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    seat_number INTEGER NOT NULL,
    player_id TEXT NOT NULL,
    player_name TEXT NOT NULL,
    seat_wind TEXT NOT NULL DEFAULT 'East',
    is_bot INTEGER NOT NULL DEFAULT 0,
    score INTEGER NOT NULL DEFAULT 1000,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_mahj_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, seat_number)
);

CREATE INDEX IF NOT EXISTS idx_mahj_seats_session ON tbl_mahj_seats (session_id);

CREATE TABLE IF NOT EXISTS tbl_mahj_moves (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    move_seq INTEGER NOT NULL,
    player_id TEXT NOT NULL,
    action_type TEXT NOT NULL,
    tile_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_mahj_sessions (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_mahj_moves_session ON tbl_mahj_moves (session_id);

CREATE TABLE IF NOT EXISTS tbl_mahj_events (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    event_seq INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_mahj_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, event_seq)
);

CREATE INDEX IF NOT EXISTS idx_mahj_events_session ON tbl_mahj_events (session_id);

CREATE TABLE IF NOT EXISTS tbl_archived_mahj_snapshots (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL UNIQUE,
    txt_mode TEXT NOT NULL DEFAULT 'tabletop',
    txt_winner_name TEXT,
    int_total_fan INTEGER NOT NULL DEFAULT 0,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_snap_mahj_code ON tbl_archived_mahj_snapshots (txt_session_code);
CREATE INDEX IF NOT EXISTS idx_snap_mahj_created ON tbl_archived_mahj_snapshots (created_at);

CREATE TABLE IF NOT EXISTS tbl_archived_mahj_snapshots_history (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL,
    txt_mode TEXT NOT NULL DEFAULT 'tabletop',
    txt_winner_name TEXT,
    int_total_fan INTEGER NOT NULL DEFAULT 0,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_hist_snap_mahj_code ON tbl_archived_mahj_snapshots_history (txt_session_code);
CREATE INDEX IF NOT EXISTS idx_hist_snap_mahj_created ON tbl_archived_mahj_snapshots_history (created_at);

-- ============================================================================
-- 8D. SANCTUARY CHECKERS TABLES (8x8 WCDF AMERICAN CHECKERS / DRAUGHTS)
-- ============================================================================
CREATE TABLE IF NOT EXISTS tbl_chk_sessions (
    id TEXT PRIMARY KEY,
    session_code TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'playing',
    turn_color TEXT NOT NULL DEFAULT 'r' CHECK (turn_color IN ('r', 'b')),
    ply_count INTEGER NOT NULL DEFAULT 0,
    winner_name TEXT,
    do_not_delete INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chk_session_code ON tbl_chk_sessions (session_code);
CREATE INDEX IF NOT EXISTS idx_chk_status ON tbl_chk_sessions (status);
CREATE INDEX IF NOT EXISTS idx_chk_do_not_delete ON tbl_chk_sessions (do_not_delete);
CREATE INDEX IF NOT EXISTS idx_chk_updated_at ON tbl_chk_sessions (updated_at);

CREATE TABLE IF NOT EXISTS tbl_chk_seats (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    seat_number INTEGER NOT NULL,
    player_id TEXT NOT NULL,
    player_name TEXT NOT NULL,
    piece_color TEXT NOT NULL DEFAULT 'r' CHECK (piece_color IN ('r', 'b')),
    is_bot INTEGER NOT NULL DEFAULT 0,
    captured_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_chk_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, seat_number)
);

CREATE INDEX IF NOT EXISTS idx_chk_seats_session ON tbl_chk_seats (session_id);

CREATE TABLE IF NOT EXISTS tbl_chk_moves (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    move_seq INTEGER NOT NULL,
    player_id TEXT NOT NULL,
    from_sq INTEGER NOT NULL,
    to_sq INTEGER NOT NULL,
    notation TEXT NOT NULL,
    is_capture INTEGER NOT NULL DEFAULT 0,
    crowned_king INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_chk_sessions (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_chk_moves_session ON tbl_chk_moves (session_id);

CREATE TABLE IF NOT EXISTS tbl_chk_events (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    event_seq INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_chk_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, event_seq)
);

CREATE INDEX IF NOT EXISTS idx_chk_events_session ON tbl_chk_events (session_id);

CREATE TABLE IF NOT EXISTS tbl_archived_chk_snapshots (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL UNIQUE,
    txt_winner_name TEXT,
    int_total_plies INTEGER NOT NULL DEFAULT 0,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_snap_chk_code ON tbl_archived_chk_snapshots (txt_session_code);
CREATE INDEX IF NOT EXISTS idx_snap_chk_created ON tbl_archived_chk_snapshots (created_at);

CREATE TABLE IF NOT EXISTS tbl_archived_chk_snapshots_history (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL,
    txt_winner_name TEXT,
    int_total_plies INTEGER NOT NULL DEFAULT 0,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_hist_snap_chk_code ON tbl_archived_chk_snapshots_history (txt_session_code);
CREATE INDEX IF NOT EXISTS idx_hist_snap_chk_created ON tbl_archived_chk_snapshots_history (created_at);

-- ============================================================================
-- 8E. LEFT CENTER RIGHT (LCR CHIP-PASSING DICE GAME) TABLES
-- ============================================================================
CREATE TABLE IF NOT EXISTS tbl_lcr_sessions (
    id TEXT PRIMARY KEY,
    session_code TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'playing',
    turn_number INTEGER NOT NULL DEFAULT 1,
    starting_chips INTEGER NOT NULL DEFAULT 3,
    center_pot INTEGER NOT NULL DEFAULT 0,
    winner_name TEXT,
    do_not_delete INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_lcr_session_code ON tbl_lcr_sessions (session_code);
CREATE INDEX IF NOT EXISTS idx_lcr_status ON tbl_lcr_sessions (status);
CREATE INDEX IF NOT EXISTS idx_lcr_do_not_delete ON tbl_lcr_sessions (do_not_delete);
CREATE INDEX IF NOT EXISTS idx_lcr_updated_at ON tbl_lcr_sessions (updated_at);

CREATE TABLE IF NOT EXISTS tbl_lcr_seats (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    seat_number INTEGER NOT NULL,
    player_id TEXT NOT NULL,
    player_name TEXT NOT NULL,
    is_bot INTEGER NOT NULL DEFAULT 0,
    chips INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_lcr_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, seat_number)
);

CREATE INDEX IF NOT EXISTS idx_lcr_seats_session ON tbl_lcr_seats (session_id);

CREATE TABLE IF NOT EXISTS tbl_lcr_moves (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    turn_number INTEGER NOT NULL,
    player_id TEXT NOT NULL,
    player_name TEXT NOT NULL,
    dice_rolled TEXT NOT NULL,
    left_passed INTEGER NOT NULL DEFAULT 0,
    center_passed INTEGER NOT NULL DEFAULT 0,
    right_passed INTEGER NOT NULL DEFAULT 0,
    chips_after INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_lcr_sessions (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_lcr_moves_session ON tbl_lcr_moves (session_id);

CREATE TABLE IF NOT EXISTS tbl_lcr_events (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    event_seq INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES tbl_lcr_sessions (id) ON DELETE CASCADE,
    UNIQUE (session_id, event_seq)
);

CREATE INDEX IF NOT EXISTS idx_lcr_events_session ON tbl_lcr_events (session_id);

CREATE TABLE IF NOT EXISTS tbl_archived_lcr_snapshots (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL UNIQUE,
    txt_winner_name TEXT,
    int_total_turns INTEGER NOT NULL DEFAULT 0,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_snap_lcr_code ON tbl_archived_lcr_snapshots (txt_session_code);
CREATE INDEX IF NOT EXISTS idx_snap_lcr_created ON tbl_archived_lcr_snapshots (created_at);

CREATE TABLE IF NOT EXISTS tbl_archived_lcr_snapshots_history (
    id TEXT PRIMARY KEY,
    txt_session_code TEXT NOT NULL,
    txt_winner_name TEXT,
    int_total_turns INTEGER NOT NULL DEFAULT 0,
    bln_do_not_delete INTEGER NOT NULL DEFAULT 0,
    json_snapshot_payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_hist_snap_lcr_code ON tbl_archived_lcr_snapshots_history (txt_session_code);
CREATE INDEX IF NOT EXISTS idx_hist_snap_lcr_created ON tbl_archived_lcr_snapshots_history (created_at);

-- ============================================================================
-- 9. COMPOSITE CLEANUP & ARCHIVAL INDEXES FOR ALL LIVE ARCADE GAMES
-- Optimizes semi-daily 3+ day stale session queries: (do_not_delete, updated_at, status)
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_bjk_cleanup_composite ON tbl_bjk_sessions (do_not_delete, updated_at, status);
CREATE INDEX IF NOT EXISTS idx_res_cleanup_composite ON tbl_res_sessions (do_not_delete, updated_at, status);
CREATE INDEX IF NOT EXISTS idx_uno_cleanup_composite ON tbl_uno_sessions (do_not_delete, updated_at, status);
CREATE INDEX IF NOT EXISTS idx_p10_cleanup_composite ON tbl_p10_sessions (do_not_delete, updated_at, status);
CREATE INDEX IF NOT EXISTS idx_pok_cleanup_composite ON tbl_pok_sessions (do_not_delete, updated_at, status);
CREATE INDEX IF NOT EXISTS idx_skp_cleanup_composite ON tbl_skp_sessions (do_not_delete, updated_at, status);
CREATE INDEX IF NOT EXISTS idx_set_cleanup_composite ON tbl_set_sessions (do_not_delete, updated_at, status);
CREATE INDEX IF NOT EXISTS idx_sol_cleanup_composite ON tbl_sol_sessions (do_not_delete, updated_at, status);
CREATE INDEX IF NOT EXISTS idx_bar_cleanup_composite ON tbl_bar_sessions (do_not_delete, updated_at, status);
CREATE INDEX IF NOT EXISTS idx_mahj_cleanup_composite ON tbl_mahj_sessions (do_not_delete, updated_at, status);
CREATE INDEX IF NOT EXISTS idx_chk_cleanup_composite ON tbl_chk_sessions (do_not_delete, updated_at, status);
CREATE INDEX IF NOT EXISTS idx_lcr_cleanup_composite ON tbl_lcr_sessions (do_not_delete, updated_at, status);
