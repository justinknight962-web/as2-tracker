//! Demonstration combat provider. Generates obviously fictional fights
//! ("Demo Daeva" vs "Training Construct") so the meter can be tried without
//! any game connection. Every encounter it produces is stored with
//! confidence = "simulated" and the UI labels it "Demo".

use crate::combat::engine::{ActorKind, CombatEvent, EventKind};

/// Small deterministic PRNG (xorshift64*), so tests are reproducible.
#[derive(Debug, Clone)]
pub struct Rng(u64);

impl Rng {
    pub fn new(seed: u64) -> Self {
        Rng(seed.max(1))
    }
    pub fn next_u64(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.0 = x;
        x.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }
    /// Uniform in [0, 1).
    pub fn f(&mut self) -> f64 {
        (self.next_u64() >> 11) as f64 / (1u64 << 53) as f64
    }
    pub fn range(&mut self, lo: f64, hi: f64) -> f64 {
        lo + (hi - lo) * self.f()
    }
}

#[derive(Debug, Clone)]
struct Skill {
    id: &'static str,
    name: &'static str,
    base: f64,
    cooldown_ms: i64,
    crit: f64,
    heal: bool,
    next_ms: i64,
}

#[derive(Debug, Clone)]
struct Actor {
    id: &'static str,
    name: &'static str,
    skills: Vec<Skill>,
}

pub const PERSONAL_ID: &str = "demo-you";
pub const TARGET_ID: &str = "demo-construct";
pub const TARGET_NAME: &str = "Training Construct (demo)";

#[derive(Debug, Clone)]
pub struct DemoGenerator {
    rng: Rng,
    actors: Vec<Actor>,
    fight_end_ms: Option<i64>,
    next_fight_ms: i64,
    enemy_next_ms: i64,
    counter: u64,
    /// Pause between fights; longer than the idle timeout so encounters end.
    pub gap_ms: i64,
}

fn sk(id: &'static str, name: &'static str, base: f64, cd: i64, crit: f64, heal: bool) -> Skill {
    Skill { id, name, base, cooldown_ms: cd, crit, heal, next_ms: 0 }
}

impl DemoGenerator {
    pub fn new(seed: u64, now_ms: i64) -> Self {
        let actors = vec![
            Actor { id: PERSONAL_ID, name: "Demo Daeva (you)", skills: vec![
                sk("d1", "Demo Strike", 900.0, 1_000, 0.25, false),
                sk("d2", "Demo Combo", 1_600.0, 2_500, 0.25, false),
                sk("d3", "Demo Burst", 6_000.0, 12_000, 0.35, false),
            ] },
            Actor { id: "demo-ally-a", name: "Demo Ally A", skills: vec![
                sk("a1", "Demo Slash", 800.0, 900, 0.2, false),
                sk("a2", "Demo Cleave", 2_200.0, 4_000, 0.2, false),
            ] },
            Actor { id: "demo-ally-b", name: "Demo Ally B", skills: vec![
                sk("b1", "Demo Bolt", 1_100.0, 1_300, 0.3, false),
                sk("b2", "Demo Barrage", 4_500.0, 9_000, 0.3, false),
            ] },
            Actor { id: "demo-ally-c", name: "Demo Ally C", skills: vec![
                sk("c1", "Demo Smite", 500.0, 1_500, 0.15, false),
                sk("c2", "Demo Mend", 2_400.0, 2_000, 0.2, true),
            ] },
        ];
        DemoGenerator { rng: Rng::new(seed), actors, fight_end_ms: None, next_fight_ms: now_ms + 500, enemy_next_ms: 0, counter: 0, gap_ms: 14_000 }
    }

    pub fn in_fight(&self) -> bool {
        self.fight_end_ms.is_some()
    }

    fn event(&mut self, t: i64, src: &Actor, s: &Skill, kind: EventKind, target: (&str, &str), amount: f64, overheal: f64, crit: bool) -> CombatEvent {
        self.counter += 1;
        CombatEvent {
            event_id: Some(format!("demo-{}-{}", t, self.counter)),
            t_ms: t,
            source_id: src.id.into(),
            source_name: Some(src.name.into()),
            source_kind: ActorKind::Player,
            target_id: target.0.into(),
            target_name: Some(target.1.into()),
            skill_id: s.id.into(),
            skill_name: Some(s.name.into()),
            kind,
            amount: amount.round(),
            overheal: overheal.round(),
            crit,
        }
    }

    /// All events between the previous call and `now_ms`.
    pub fn tick(&mut self, now_ms: i64) -> Vec<CombatEvent> {
        let mut out = Vec::new();
        if self.fight_end_ms.is_none() {
            if now_ms < self.next_fight_ms {
                return out;
            }
            let start = self.next_fight_ms;
            let len = self.rng.range(35_000.0, 70_000.0) as i64;
            self.fight_end_ms = Some(start + len);
            self.enemy_next_ms = start + 1_500;
            for a in 0..self.actors.len() {
                for s in 0..self.actors[a].skills.len() {
                    let jitter = self.rng.range(0.0, 800.0) as i64;
                    self.actors[a].skills[s].next_ms = start + jitter;
                }
            }
        }
        let end = self.fight_end_ms.unwrap_or(now_ms);
        let until = now_ms.min(end);
        for a in 0..self.actors.len() {
            for s in 0..self.actors[a].skills.len() {
                while self.actors[a].skills[s].next_ms <= until {
                    let actor = self.actors[a].clone();
                    let skill = actor.skills[s].clone();
                    let crit = self.rng.f() < skill.crit;
                    let amount = skill.base * self.rng.range(0.85, 1.15) * if crit { 1.6 } else { 1.0 };
                    let ev = if skill.heal {
                        let over = amount * self.rng.range(0.0, 0.4);
                        let tgt = self.actors[(self.rng.next_u64() % 4) as usize].clone();
                        self.event(skill.next_ms, &actor, &skill, EventKind::Heal, (tgt.id, tgt.name), amount, over, crit)
                    } else {
                        self.event(skill.next_ms, &actor, &skill, EventKind::Damage, (TARGET_ID, TARGET_NAME), amount, 0.0, crit)
                    };
                    out.push(ev);
                    let cd = (skill.cooldown_ms as f64 * self.rng.range(0.9, 1.3)) as i64;
                    self.actors[a].skills[s].next_ms += cd.max(200);
                }
            }
        }
        while self.enemy_next_ms <= until {
            let t = self.enemy_next_ms;
            let victim = self.actors[(self.rng.next_u64() % 4) as usize].clone();
            self.counter += 1;
            out.push(CombatEvent {
                event_id: Some(format!("demo-{}-{}", t, self.counter)),
                t_ms: t,
                source_id: TARGET_ID.into(),
                source_name: Some(TARGET_NAME.into()),
                source_kind: ActorKind::Enemy,
                target_id: victim.id.into(),
                target_name: Some(victim.name.into()),
                skill_id: "e1".into(),
                skill_name: Some("Construct Slam (demo)".into()),
                kind: EventKind::Damage,
                amount: self.rng.range(1_500.0, 3_500.0).round(),
                overheal: 0.0,
                crit: false,
            });
            self.enemy_next_ms += self.rng.range(1_500.0, 3_000.0) as i64;
        }
        if now_ms >= end {
            // The construct is defeated; the meter's idle timeout ends the encounter.
            self.counter += 1;
            out.push(CombatEvent {
                event_id: Some(format!("demo-{}-{}", end, self.counter)),
                t_ms: end,
                source_id: PERSONAL_ID.into(),
                source_name: Some("Demo Daeva (you)".into()),
                source_kind: ActorKind::Player,
                target_id: TARGET_ID.into(),
                target_name: Some(TARGET_NAME.into()),
                skill_id: String::new(),
                skill_name: None,
                kind: EventKind::Death,
                amount: 0.0,
                overheal: 0.0,
                crit: false,
            });
            self.fight_end_ms = None;
            self.next_fight_ms = end + self.gap_ms;
        }
        out.sort_by_key(|e| e.t_ms);
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::combat::engine::{Encounter, StatsOptions};

    #[test]
    fn deterministic_and_labelled() {
        let mut a = DemoGenerator::new(42, 0);
        let mut b = DemoGenerator::new(42, 0);
        let (ea, eb): (Vec<_>, Vec<_>) = ((1..=60).flat_map(|i| a.tick(i * 1000)).collect(), (1..=60).flat_map(|i| b.tick(i * 1000)).collect());
        assert_eq!(ea, eb);
        assert!(!ea.is_empty());
        assert!(ea.iter().all(|e| e.source_name.as_deref().unwrap_or("").contains("Demo") || e.source_name.as_deref().unwrap_or("").contains("(demo)")));
    }

    #[test]
    fn fight_ends_then_pauses() {
        let mut g = DemoGenerator::new(7, 0);
        let mut enc = Encounter::new();
        let mut t = 0;
        while t < 75_000 {
            t += 250;
            for e in g.tick(t) {
                enc.ingest(e);
            }
            if enc.check_idle(t, 10_000) {
                break;
            }
        }
        assert!(!g.in_fight() || t >= 75_000);
        let s = enc.summary(&StatsOptions { personal_id: Some(PERSONAL_ID.into()), ..Default::default() });
        assert_eq!(s.duplicates, 0);
        assert_eq!(s.actors.len(), 4);
        assert_eq!(s.personal_id.as_deref(), Some(PERSONAL_ID));
        assert!(s.party_dps > 0.0 && s.total_healing > 0.0);
        assert!(s.duration_ms >= 30_000 && s.duration_ms <= 70_000, "duration {}", s.duration_ms);
    }
}
