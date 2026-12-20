//! Typed records for the user-editable tables.
//!
//! Each `entity!` invocation declares one table's Rust struct (exported to
//! TypeScript by ts-rs) and implements `Record`, which gives list / get /
//! save / delete with bound parameters. Column names are compile-time
//! constants, never user input, so the generated SQL cannot be injected into.

use crate::error::{AppError, AppResult};
use crate::security::{check_hex_color, check_https_url, check_json_limits, finite_non_negative, non_negative, require_name};
use rusqlite::{params_from_iter, Connection, OptionalExtension, Row, ToSql};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use ts_rs::TS;

/// Filters accepted by every `entity_list` call.
#[derive(Debug, Clone, Default, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct ListFilter {
    /// Parent row (for example the quest of an objective).
    #[serde(default)]
    #[ts(optional)]
    pub parent_id: Option<i64>,
    /// Only rows for this character.
    #[serde(default)]
    #[ts(optional)]
    pub character_id: Option<i64>,
    /// With `character_id`: also include rows not tied to any character.
    #[serde(default)]
    #[ts(optional)]
    pub include_shared: Option<bool>,
    #[serde(default)]
    #[ts(optional)]
    pub limit: Option<u32>,
}

pub trait Validate {
    fn validate(&self) -> AppResult<()>;
}

pub trait Record: Sized + Serialize + DeserializeOwned + Validate {
    const TABLE: &'static str;
    const ORDER: &'static str;
    const PARENT: &'static str;
    const CHARACTER: &'static str;
    const COLUMNS: &'static [&'static str];
    fn id(&self) -> Option<i64>;
    fn from_row(row: &Row) -> rusqlite::Result<Self>;
    fn values(&self) -> Vec<&dyn ToSql>;

    fn list(conn: &Connection, f: &ListFilter) -> AppResult<Vec<Self>> {
        let mut sql = format!("SELECT * FROM {} WHERE 1=1", Self::TABLE);
        let mut args: Vec<i64> = Vec::new();
        if let Some(p) = f.parent_id {
            if Self::PARENT.is_empty() {
                return Err(AppError::Validation(format!("{} has no parent filter", Self::TABLE)));
            }
            sql.push_str(&format!(" AND {} = ?", Self::PARENT));
            args.push(p);
        }
        if let Some(c) = f.character_id {
            if !Self::CHARACTER.is_empty() {
                if f.include_shared.unwrap_or(false) {
                    sql.push_str(&format!(" AND ({0} = ? OR {0} IS NULL)", Self::CHARACTER));
                } else {
                    sql.push_str(&format!(" AND {} = ?", Self::CHARACTER));
                }
                args.push(c);
            }
        }
        sql.push_str(&format!(" ORDER BY {}", Self::ORDER));
        if let Some(l) = f.limit {
            sql.push_str(&format!(" LIMIT {}", l.min(100_000)));
        }
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map(params_from_iter(args), Self::from_row)?;
        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    fn get(conn: &Connection, id: i64) -> AppResult<Self> {
        conn.query_row(&format!("SELECT * FROM {} WHERE id = ?1", Self::TABLE), [id], Self::from_row)
            .optional()?
            .ok_or_else(|| AppError::NotFound(format!("{} #{id}", Self::TABLE)))
    }

    fn save(&self, conn: &Connection) -> AppResult<Self> {
        self.validate()?;
        check_json_limits(&serde_json::to_value(self)?)?;
        let mut vals = self.values();
        let id = match self.id() {
            Some(id) => {
                let sets: Vec<String> = Self::COLUMNS.iter().enumerate().map(|(i, c)| format!("{c} = ?{}", i + 1)).collect();
                let sql = format!(
                    "UPDATE {} SET {}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?{}",
                    Self::TABLE,
                    sets.join(", "),
                    Self::COLUMNS.len() + 1
                );
                vals.push(&id as &dyn ToSql);
                let changed = conn.execute(&sql, params_from_iter(vals))?;
                if changed == 0 {
                    return Err(AppError::NotFound(format!("{} #{id}", Self::TABLE)));
                }
                id
            }
            None => {
                let marks: Vec<String> = (1..=Self::COLUMNS.len()).map(|i| format!("?{i}")).collect();
                let sql = format!("INSERT INTO {} ({}) VALUES ({})", Self::TABLE, Self::COLUMNS.join(", "), marks.join(", "));
                conn.execute(&sql, params_from_iter(vals))?;
                conn.last_insert_rowid()
            }
        };
        Self::get(conn, id)
    }

    fn delete(conn: &Connection, id: i64) -> AppResult<()> {
        conn.execute(&format!("DELETE FROM {} WHERE id = ?1", Self::TABLE), [id])?;
        Ok(())
    }
}

macro_rules! entity {
    ($(#[$doc:meta])* $name:ident, table: $table:literal, order: $order:literal, parent: $parent:literal, character: $charcol:literal,
     { $( $(#[$fdoc:meta])* $field:ident : $ty:ty ),* $(,)? }) => {
        $(#[$doc])*
        #[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
        #[ts(export)]
        #[serde(rename_all = "camelCase")]
        pub struct $name {
            #[serde(default)]
            #[ts(optional = nullable)]
            pub id: Option<i64>,
            $( $(#[$fdoc])* pub $field: $ty, )*
            #[serde(default)]
            #[ts(optional = nullable)]
            pub created_at: Option<String>,
            #[serde(default)]
            #[ts(optional = nullable)]
            pub updated_at: Option<String>,
        }

        impl Record for $name {
            const TABLE: &'static str = $table;
            const ORDER: &'static str = $order;
            const PARENT: &'static str = $parent;
            const CHARACTER: &'static str = $charcol;
            const COLUMNS: &'static [&'static str] = &[$(stringify!($field)),*];
            fn id(&self) -> Option<i64> { self.id }
            fn from_row(row: &Row) -> rusqlite::Result<Self> {
                Ok(Self {
                    id: Some(row.get("id")?),
                    $( $field: row.get(stringify!($field))?, )*
                    created_at: row.get("created_at")?,
                    updated_at: row.get("updated_at")?,
                })
            }
            fn values(&self) -> Vec<&dyn ToSql> {
                vec![$( &self.$field as &dyn ToSql ),*]
            }
        }
    };
}

entity!(
    /// A player character. Entered by hand; never linked to a game account.
    Character, table: "characters", order: "archived, sort_order, id", parent: "", character: "id", {
    name: String, region: String, server: String, class_name: String, level: i64, faction: String,
    gear_score: Option<i64>, kina: i64, color: String, profile_url: Option<String>, notes: String,
    archived: bool, sort_order: i64, source: String,
});
impl Validate for Character {
    fn validate(&self) -> AppResult<()> {
        require_name("Character name", &self.name)?;
        if !(0..=10_000).contains(&self.level) {
            return Err(AppError::Validation("Level must be between 0 and 10000.".into()));
        }
        non_negative("Kina", self.kina)?;
        if let Some(g) = self.gear_score { non_negative("Gear score", g)?; }
        check_hex_color("Colour", &self.color)?;
        if let Some(u) = &self.profile_url { check_https_url(u)?; }
        Ok(())
    }
}

entity!(CharacterStat, table: "character_stats", order: "stat, recorded_at DESC", parent: "character_id", character: "character_id", {
    character_id: i64, stat: String, value: f64, recorded_at: String, source: String,
});
impl Validate for CharacterStat {
    fn validate(&self) -> AppResult<()> {
        require_name("Stat name", &self.stat)?;
        if !self.value.is_finite() { return Err(AppError::Validation("Stat value must be a number.".into())); }
        Ok(())
    }
}

entity!(Build, table: "builds", order: "is_active DESC, name", parent: "", character: "character_id", {
    character_id: Option<i64>, name: String, class_name: String, skills: String, notes: String, is_active: bool, source: String,
});
impl Validate for Build { fn validate(&self) -> AppResult<()> { require_name("Build name", &self.name) } }

entity!(BuildItem, table: "build_items", order: "id", parent: "build_id", character: "", {
    build_id: i64, slot: String, item_name: String, enhancement: i64,
    /// One "Stat: value" pair per line, typed by the user.
    stats: String, planned: bool, notes: String, source: String,
});
impl Validate for BuildItem {
    fn validate(&self) -> AppResult<()> { require_name("Slot", &self.slot)?; non_negative("Enhancement", self.enhancement) }
}

entity!(Encounter, table: "encounters", order: "started_at DESC", parent: "", character: "character_id", {
    name: String, character_id: Option<i64>, build_id: Option<i64>, started_at: String, ended_at: String,
    duration_ms: i64, total_damage: f64, total_healing: f64, personal_dps: f64, party_dps: f64, peak_dps: f64,
    crit_rate: f64, event_count: i64, boss: String, dungeon: String, zone: String, tags: String, notes: String,
    favourite: bool, provider: String, confidence: String,
});
impl Validate for Encounter {
    fn validate(&self) -> AppResult<()> {
        require_name("Encounter name", &self.name)?;
        non_negative("Duration", self.duration_ms)?;
        finite_non_negative("Total damage", self.total_damage)
    }
}

entity!(Quest, table: "quests", order: "favourite DESC, priority, name", parent: "", character: "character_id", {
    character_id: Option<i64>, quest_code: String, name: String, description: String,
    /// main, side, daily, weekly, regional, event, repeatable, hidden
    category: String, region: String, required_level: Option<i64>, prerequisite_id: Option<i64>,
    start_npc: String, end_npc: String, rewards: String, exp_reward: Option<i64>, kina_reward: Option<i64>,
    /// locked, available, active, completed
    status: String,
    /// once, daily, weekly
    repeatable: String, favourite: bool, priority: i64, source_ref: String, source: String,
});
impl Validate for Quest {
    fn validate(&self) -> AppResult<()> {
        require_name("Quest name", &self.name)?;
        if !["locked", "available", "active", "completed"].contains(&self.status.as_str()) {
            return Err(AppError::Validation("Unknown quest status.".into()));
        }
        if let (Some(p), Some(id)) = (self.prerequisite_id, self.id) {
            if p == id { return Err(AppError::Validation("A quest cannot be its own prerequisite.".into())); }
        }
        if let Some(k) = self.kina_reward { non_negative("Kina reward", k)?; }
        if let Some(x) = self.exp_reward { non_negative("Experience reward", x)?; }
        Ok(())
    }
}

entity!(QuestObjective, table: "quest_objectives", order: "sort_order, id", parent: "quest_id", character: "", {
    quest_id: i64, text: String, done: bool, marker_id: Option<i64>, sort_order: i64, source: String,
});
impl Validate for QuestObjective { fn validate(&self) -> AppResult<()> { require_name("Objective", &self.text) } }

entity!(MapRegion, table: "map_regions", order: "id", parent: "", character: "", {
    name: String,
    /// File name inside the app's maps folder, or null for the demo grid.
    image_file: Option<String>, width: i64, height: i64,
    game_x_min: Option<f64>, game_x_max: Option<f64>, game_y_min: Option<f64>, game_y_max: Option<f64>,
    notes: String, source: String,
});
impl Validate for MapRegion {
    fn validate(&self) -> AppResult<()> {
        require_name("Region name", &self.name)?;
        if self.width <= 0 || self.height <= 0 { return Err(AppError::Validation("Map size must be positive.".into())); }
        if let Some(f) = &self.image_file { crate::security::safe_file_name(f)?; }
        Ok(())
    }
}

entity!(MapMarker, table: "map_markers", order: "category, name", parent: "region_id", character: "", {
    region_id: i64, name: String, category: String,
    /// Image pixel coordinates (0..width, 0..height).
    x: f64, y: f64, description: String, favourite: bool, completed: bool, quest_id: Option<i64>,
    last_verified: Option<String>, source_ref: String, source: String,
});
impl Validate for MapMarker {
    fn validate(&self) -> AppResult<()> {
        require_name("Marker name", &self.name)?;
        if !self.x.is_finite() || !self.y.is_finite() { return Err(AppError::Validation("Marker position is invalid.".into())); }
        Ok(())
    }
}

entity!(Pet, table: "pets", order: "owned, favourite DESC, name", parent: "", character: "", {
    name: String, rarity: String, category: String, acquisition: String, location: String, materials: String,
    owned: bool, target_attempts: Option<i64>, attempts: i64, minutes_spent: f64, favourite: bool, notes: String, source: String,
});
impl Validate for Pet {
    fn validate(&self) -> AppResult<()> {
        require_name("Pet name", &self.name)?;
        non_negative("Attempts", self.attempts)?;
        if let Some(t) = self.target_attempts { non_negative("Target attempts", t)?; }
        finite_non_negative("Minutes", self.minutes_spent)
    }
}

entity!(PetAttempt, table: "pet_attempts", order: "created_at DESC", parent: "pet_id", character: "", {
    pet_id: i64, attempts: i64, minutes: f64, success: bool, notes: String, source: String,
});
impl Validate for PetAttempt {
    fn validate(&self) -> AppResult<()> { non_negative("Attempts", self.attempts)?; finite_non_negative("Minutes", self.minutes) }
}

entity!(Collection, table: "collections", order: "category, name", parent: "", character: "", {
    name: String,
    /// "cube" collections feed the dashboard's cube widget.
    category: String, region: String, notes: String, source: String,
});
impl Validate for Collection { fn validate(&self) -> AppResult<()> { require_name("Collection name", &self.name) } }

entity!(CollectionItem, table: "collection_items", order: "completed, name", parent: "collection_id", character: "", {
    collection_id: i64, name: String, region: String, completed: bool, favourite: bool, marker_id: Option<i64>, notes: String, source: String,
});
impl Validate for CollectionItem { fn validate(&self) -> AppResult<()> { require_name("Item name", &self.name) } }

entity!(Boss, table: "bosses", order: "favourite DESC, name", parent: "", character: "", {
    name: String,
    /// world, regional, elite, dungeon, event
    kind: String, region: String, location: String, requirements: String,
    /// Respawn interval the user observed or read. Null = unknown.
    respawn_minutes: Option<i64>, schedule_note: String, loot_notes: String,
    /// official, community, personal
    reliability: String, favourite: bool, notify: bool, source: String,
});
impl Validate for Boss {
    fn validate(&self) -> AppResult<()> {
        require_name("Boss name", &self.name)?;
        if let Some(m) = self.respawn_minutes { if m <= 0 { return Err(AppError::Validation("Respawn time must be more than 0 minutes.".into())); } }
        Ok(())
    }
}

entity!(BossObservation, table: "boss_observations", order: "observed_at DESC", parent: "boss_id", character: "", {
    boss_id: i64,
    /// spawn or defeat
    kind: String, observed_at: String, notes: String, source: String,
});
impl Validate for BossObservation {
    fn validate(&self) -> AppResult<()> {
        if !["spawn", "defeat"].contains(&self.kind.as_str()) { return Err(AppError::Validation("Observation must be spawn or defeat.".into())); }
        check_timestamp(&self.observed_at)
    }
}

entity!(Dungeon, table: "dungeons", order: "name", parent: "", character: "", {
    name: String, difficulty: String, requirements: String, bosses: String,
    daily_limit: Option<i64>, weekly_limit: Option<i64>, notes: String, source: String,
});
impl Validate for Dungeon {
    fn validate(&self) -> AppResult<()> {
        require_name("Dungeon name", &self.name)?;
        if let Some(l) = self.daily_limit { non_negative("Daily limit", l)?; }
        if let Some(l) = self.weekly_limit { non_negative("Weekly limit", l)?; }
        Ok(())
    }
}

entity!(DungeonRun, table: "dungeon_runs", order: "run_at DESC", parent: "dungeon_id", character: "character_id", {
    dungeon_id: i64, character_id: Option<i64>, encounter_id: Option<i64>, run_at: String, duration_s: Option<i64>,
    completed: bool, loot: String, notes: String, source: String,
});
impl Validate for DungeonRun {
    fn validate(&self) -> AppResult<()> {
        check_timestamp(&self.run_at)?;
        if let Some(d) = self.duration_s { non_negative("Duration", d)?; }
        Ok(())
    }
}

entity!(FarmingSession, table: "farming_sessions", order: "started_at DESC", parent: "", character: "character_id", {
    character_id: Option<i64>, location: String, activity: String, started_at: String, ended_at: Option<String>,
    paused_ms: i64, paused_since: Option<String>, kina_start: i64, kina_end: Option<i64>,
    /// Kina actually received from selling loot (realised).
    item_sales: i64,
    /// Estimated value of loot not sold yet. Never added to profit.
    unsold_value: i64, exp_gained: i64, goal_kina: Option<i64>, notes: String, source: String,
});
impl Validate for FarmingSession {
    fn validate(&self) -> AppResult<()> {
        check_timestamp(&self.started_at)?;
        if let Some(e) = &self.ended_at { check_timestamp(e)?; }
        non_negative("Paused time", self.paused_ms)?;
        non_negative("Starting Kina", self.kina_start)?;
        if let Some(k) = self.kina_end { non_negative("Ending Kina", k)?; }
        non_negative("Item sales", self.item_sales)?;
        non_negative("Unsold value", self.unsold_value)?;
        non_negative("Experience", self.exp_gained)
    }
}

entity!(FarmingLoot, table: "farming_loot", order: "id", parent: "session_id", character: "", {
    session_id: i64, item_name: String, quantity: i64, unit_value: i64, sold: bool, source: String,
});
impl Validate for FarmingLoot {
    fn validate(&self) -> AppResult<()> { require_name("Item name", &self.item_name)?; non_negative("Quantity", self.quantity)?; non_negative("Value", self.unit_value) }
}

entity!(FarmingExpense, table: "farming_expenses", order: "id", parent: "session_id", character: "", {
    session_id: i64,
    /// consumables, repair, other
    category: String, amount: i64, notes: String, source: String,
});
impl Validate for FarmingExpense { fn validate(&self) -> AppResult<()> { non_negative("Expense", self.amount) } }

entity!(MarketItem, table: "market_items", order: "watch DESC, name", parent: "", character: "", {
    name: String, category: String, watch: bool, quantity_held: i64, fee_percent: f64, notes: String, source: String,
});
impl Validate for MarketItem {
    fn validate(&self) -> AppResult<()> {
        require_name("Item name", &self.name)?;
        non_negative("Quantity held", self.quantity_held)?;
        if !(0.0..=100.0).contains(&self.fee_percent) { return Err(AppError::Validation("Fee must be between 0 and 100%.".into())); }
        Ok(())
    }
}

entity!(MarketPrice, table: "market_prices", order: "recorded_at DESC", parent: "item_id", character: "", {
    item_id: i64, price: i64, recorded_at: String, notes: String, source: String,
});
impl Validate for MarketPrice {
    fn validate(&self) -> AppResult<()> { non_negative("Price", self.price)?; check_timestamp(&self.recorded_at) }
}

entity!(Transaction, table: "transactions", order: "occurred_at DESC", parent: "item_id", character: "character_id", {
    character_id: Option<i64>, item_id: Option<i64>,
    /// buy, sell, income, expense
    kind: String, item_name: String, quantity: i64, unit_price: i64, fee: i64, occurred_at: String, notes: String, source: String,
});
impl Validate for Transaction {
    fn validate(&self) -> AppResult<()> {
        if !["buy", "sell", "income", "expense"].contains(&self.kind.as_str()) { return Err(AppError::Validation("Unknown transaction type.".into())); }
        non_negative("Quantity", self.quantity)?; non_negative("Price", self.unit_price)?; non_negative("Fee", self.fee)?;
        check_timestamp(&self.occurred_at)
    }
}

entity!(DailyTask, table: "daily_tasks", order: "sort_order, id", parent: "", character: "", {
    name: String, category: String,
    /// daily, weekly, interval (every `interval_days` days) or once
    period: String, interval_days: i64, target_count: i64,
    /// character, server or account
    scope: String, priority: i64, est_minutes: Option<i64>, enabled: bool, sort_order: i64,
    /// community (from fan guides, unverified) or user
    verification: String, notes: String, source: String,
});
impl Validate for DailyTask {
    fn validate(&self) -> AppResult<()> {
        require_name("Task name", &self.name)?;
        if !["daily", "weekly", "interval", "once"].contains(&self.period.as_str()) { return Err(AppError::Validation("Unknown task period.".into())); }
        if !["character", "server", "account"].contains(&self.scope.as_str()) { return Err(AppError::Validation("Unknown task scope.".into())); }
        if !(1..=9999).contains(&self.target_count) { return Err(AppError::Validation("Target must be between 1 and 9999.".into())); }
        if !(1..=365).contains(&self.interval_days) { return Err(AppError::Validation("Interval must be 1 to 365 days.".into())); }
        Ok(())
    }
}

fn check_timestamp(s: &str) -> AppResult<()> {
    chrono::DateTime::parse_from_rfc3339(s)
        .map(|_| ())
        .map_err(|_| AppError::Validation(format!("'{s}' is not a valid date and time.")))
}

macro_rules! entity_kinds {
    ($( $variant:ident => $ty:ty ),* $(,)?) => {
        /// Every table reachable through the generic entity commands.
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
        #[ts(export)]
        #[serde(rename_all = "camelCase")]
        pub enum EntityKind { $($variant),* }

        impl EntityKind {
            pub const ALL: &'static [EntityKind] = &[$(EntityKind::$variant),*];
            pub fn table(self) -> &'static str { match self { $(EntityKind::$variant => <$ty>::TABLE),* } }
        }

        pub fn list_json(conn: &Connection, kind: EntityKind, f: &ListFilter) -> AppResult<serde_json::Value> {
            match kind { $(EntityKind::$variant => Ok(serde_json::to_value(<$ty>::list(conn, f)?)?)),* }
        }

        pub fn get_json(conn: &Connection, kind: EntityKind, id: i64) -> AppResult<serde_json::Value> {
            match kind { $(EntityKind::$variant => Ok(serde_json::to_value(<$ty>::get(conn, id)?)?)),* }
        }

        pub fn save_json(conn: &Connection, kind: EntityKind, v: serde_json::Value) -> AppResult<serde_json::Value> {
            match kind {
                $(EntityKind::$variant => {
                    let r: $ty = serde_json::from_value(v)
                        .map_err(|e| AppError::Validation(format!("Invalid {} record: {e}", <$ty>::TABLE)))?;
                    Ok(serde_json::to_value(r.save(conn)?)?)
                }),*
            }
        }

        pub fn delete(conn: &Connection, kind: EntityKind, id: i64) -> AppResult<()> {
            match kind { $(EntityKind::$variant => <$ty>::delete(conn, id)),* }
        }
    };
}

entity_kinds! {
    Characters => Character,
    CharacterStats => CharacterStat,
    Builds => Build,
    BuildItems => BuildItem,
    Encounters => Encounter,
    Quests => Quest,
    QuestObjectives => QuestObjective,
    MapRegions => MapRegion,
    MapMarkers => MapMarker,
    Pets => Pet,
    PetAttempts => PetAttempt,
    Collections => Collection,
    CollectionItems => CollectionItem,
    Bosses => Boss,
    BossObservations => BossObservation,
    Dungeons => Dungeon,
    DungeonRuns => DungeonRun,
    FarmingSessions => FarmingSession,
    FarmingLoot => FarmingLoot,
    FarmingExpenses => FarmingExpense,
    MarketItems => MarketItem,
    MarketPrices => MarketPrice,
    Transactions => Transaction,
    DailyTasks => DailyTask,
}

/// Saves several records of one kind in a single transaction (bulk edit).
pub fn save_many_json(conn: &mut Connection, kind: EntityKind, items: Vec<serde_json::Value>) -> AppResult<Vec<serde_json::Value>> {
    if items.len() > 10_000 {
        return Err(AppError::Validation("Too many records in one bulk edit (10000 max).".into()));
    }
    let tx = conn.transaction()?;
    let mut out = Vec::with_capacity(items.len());
    for v in items {
        out.push(save_json(&tx, kind, v)?);
    }
    tx.commit()?;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::Db;

    fn character(name: &str) -> Character {
        Character {
            id: None, name: name.into(), region: "Global".into(), server: "S1".into(), class_name: "".into(), level: 10,
            faction: "".into(), gear_score: None, kina: 0, color: "#D4AF37".into(), profile_url: None, notes: "".into(),
            archived: false, sort_order: 0, source: "manual".into(), created_at: None, updated_at: None,
        }
    }

    #[test]
    fn crud_round_trip() {
        let db = Db::memory().unwrap();
        let c = db.conn();
        let saved = character("Aria").save(&c).unwrap();
        assert!(saved.id.is_some() && saved.created_at.is_some());
        let mut edit = saved.clone();
        edit.level = 45;
        let updated = edit.save(&c).unwrap();
        assert_eq!(updated.level, 45);
        assert_eq!(Character::list(&c, &ListFilter::default()).unwrap().len(), 1);
        Character::delete(&c, saved.id.unwrap()).unwrap();
        assert!(Character::get(&c, saved.id.unwrap()).is_err());
    }

    #[test]
    fn validation_rejects_bad_input() {
        let db = Db::memory().unwrap();
        let c = db.conn();
        assert!(character("  ").save(&c).is_err());
        let mut bad = character("X");
        bad.kina = -5;
        assert!(bad.save(&c).is_err());
        let mut bad_url = character("X");
        bad_url.profile_url = Some("javascript:alert(1)".into());
        assert!(bad_url.save(&c).is_err());
        let mut missing = character("Ghost");
        missing.id = Some(999);
        assert!(matches!(missing.save(&c), Err(AppError::NotFound(_))));
    }

    #[test]
    fn character_isolation() {
        let db = Db::memory().unwrap();
        let c = db.conn();
        let a = character("A").save(&c).unwrap().id.unwrap();
        let b = character("B").save(&c).unwrap().id.unwrap();
        for (cid, name) in [(Some(a), "A quest"), (Some(b), "B quest"), (None, "Shared quest")] {
            let q = serde_json::json!({"characterId": cid, "questCode": "", "name": name, "description": "", "category": "side",
                "region": "", "requiredLevel": null, "prerequisiteId": null, "startNpc": "", "endNpc": "", "rewards": "",
                "expReward": null, "kinaReward": null, "status": "active", "repeatable": "once", "favourite": false,
                "priority": 2, "sourceRef": "", "source": "manual"});
            save_json(&c, EntityKind::Quests, q).unwrap();
        }
        let only_a = Quest::list(&c, &ListFilter { character_id: Some(a), ..Default::default() }).unwrap();
        assert_eq!(only_a.iter().map(|q| q.name.as_str()).collect::<Vec<_>>(), vec!["A quest"]);
        let a_shared = Quest::list(&c, &ListFilter { character_id: Some(a), include_shared: Some(true), ..Default::default() }).unwrap();
        assert_eq!(a_shared.len(), 2);
        assert!(a_shared.iter().all(|q| q.name != "B quest"));
    }

    #[test]
    fn cascade_delete_children() {
        let db = Db::memory().unwrap();
        let c = db.conn();
        let col = save_json(&c, EntityKind::Collections, serde_json::json!({"name":"Cubes","category":"cube","region":"","notes":"","source":"manual"})).unwrap();
        let cid = col["id"].as_i64().unwrap();
        save_json(&c, EntityKind::CollectionItems, serde_json::json!({"collectionId":cid,"name":"Cube 1","region":"","completed":false,"favourite":false,"markerId":null,"notes":"","source":"manual"})).unwrap();
        delete(&c, EntityKind::Collections, cid).unwrap();
        let n: i64 = c.query_row("SELECT count(*) FROM collection_items", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 0);
    }

    /// The "Delete character" warning in CharactersPage.tsx describes exactly this.
    #[test]
    fn deleting_a_character_removes_its_records_but_keeps_fights() {
        let db = Db::memory().unwrap();
        let c = db.conn();
        let a = character("A").save(&c).unwrap().id.unwrap();
        c.execute("INSERT INTO quests (character_id, name, source) VALUES (?1, 'Q', 'manual')", [a]).unwrap();
        c.execute("INSERT INTO farming_sessions (character_id, location, started_at, source) VALUES (?1, 'Field', '2026-01-01T00:00:00Z', 'manual')", [a]).unwrap();
        c.execute("INSERT INTO encounters (character_id, name, started_at, ended_at, duration_ms, provider, confidence) VALUES (?1, 'Fight', '2026-01-01T00:00:00Z', '2026-01-01T00:01:00Z', 60000, 'demo', 'simulated')", [a]).unwrap();
        Character::delete(&c, a).unwrap();
        let count = |sql: &str| -> i64 { c.query_row(sql, [], |r| r.get(0)).unwrap() };
        assert_eq!(count("SELECT count(*) FROM quests"), 0);
        assert_eq!(count("SELECT count(*) FROM farming_sessions"), 0);
        assert_eq!(count("SELECT count(*) FROM encounters WHERE character_id IS NULL"), 1);
    }

    #[test]
    fn malformed_json_is_rejected_not_panicking() {
        let db = Db::memory().unwrap();
        let c = db.conn();
        assert!(save_json(&c, EntityKind::Pets, serde_json::json!({"name": 5})).is_err());
        assert!(save_json(&c, EntityKind::Pets, serde_json::json!("nope")).is_err());
    }

    #[test]
    fn bulk_save_is_atomic() {
        let db = Db::memory().unwrap();
        let mut c = db.conn();
        let ok = serde_json::json!({"name":"Good","category":"","region":"","notes":"","source":"manual"});
        let bad = serde_json::json!({"name":"","category":"","region":"","notes":"","source":"manual"});
        assert!(save_many_json(&mut c, EntityKind::Collections, vec![ok.clone(), bad]).is_err());
        let n: i64 = c.query_row("SELECT count(*) FROM collections", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 0, "a failed bulk edit must not leave partial writes");
        assert_eq!(save_many_json(&mut c, EntityKind::Collections, vec![ok]).unwrap().len(), 1);
    }
}
