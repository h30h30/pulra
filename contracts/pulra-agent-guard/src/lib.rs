#![no_std]
use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short, token, Address, Env, String, Vec,
};

const DAY_SECONDS: u64 = 86_400;
const TTL_THRESHOLD: u32 = 17_280 * 7;
const TTL_BUMP: u32 = 17_280 * 30;

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Admin,
    Token,
    Stats,
    AgentList,
    Agent(Address),
}

#[contracttype]
#[derive(Clone)]
pub struct AgentRecord {
    pub address: Address,
    pub name: String,
    pub daily_limit: i128,
    pub max_per_tx: i128,
    pub spent_today: i128,
    pub window_start: u64,
    pub total_spent: i128,
    pub tx_count: u32,
    pub blocked_count: u32,
    pub created_at: u64,
    pub last_tx_at: u64,
}

#[contracttype]
#[derive(Clone)]
pub struct GlobalStats {
    pub total_agents: u32,
    pub total_payments: u32,
    pub total_blocked: u32,
    pub total_volume: i128,
}

#[contract]
pub struct PulraAgentGuard;

#[contractimpl]
impl PulraAgentGuard {
    pub fn init(env: Env, admin: Address, token: Address) {
        if env.storage().instance().has(&DataKey::Admin) {
            panic!("already initialized");
        }
        admin.require_auth();
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::Token, &token);
        env.storage().instance().set(
            &DataKey::Stats,
            &GlobalStats {
                total_agents: 0,
                total_payments: 0,
                total_blocked: 0,
                total_volume: 0,
            },
        );
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_BUMP);
    }

    pub fn register_agent(
        env: Env,
        agent: Address,
        name: String,
        daily_limit: i128,
        max_per_tx: i128,
    ) -> AgentRecord {
        agent.require_auth();
        if daily_limit <= 0 || max_per_tx <= 0 || max_per_tx > daily_limit {
            panic!("invalid spending limits");
        }

        let now = env.ledger().timestamp();
        let key = DataKey::Agent(agent.clone());
        let existing: Option<AgentRecord> = env.storage().persistent().get(&key);

        let record = match existing {
            Some(mut rec) => {
                rec.name = name;
                rec.daily_limit = daily_limit;
                rec.max_per_tx = max_per_tx;
                rec
            }
            None => {
                let mut list: Vec<Address> = env
                    .storage()
                    .persistent()
                    .get(&DataKey::AgentList)
                    .unwrap_or_else(|| Vec::new(&env));
                list.push_back(agent.clone());
                env.storage().persistent().set(&DataKey::AgentList, &list);
                env.storage()
                    .persistent()
                    .extend_ttl(&DataKey::AgentList, TTL_THRESHOLD, TTL_BUMP);

                let mut stats = Self::get_stats(env.clone());
                stats.total_agents += 1;
                env.storage().instance().set(&DataKey::Stats, &stats);

                AgentRecord {
                    address: agent.clone(),
                    name,
                    daily_limit,
                    max_per_tx,
                    spent_today: 0,
                    window_start: now,
                    total_spent: 0,
                    tx_count: 0,
                    blocked_count: 0,
                    created_at: now,
                    last_tx_at: 0,
                }
            }
        };

        env.storage().persistent().set(&key, &record);
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_BUMP);
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_BUMP);

        env.events()
            .publish((symbol_short!("reg"), agent), (daily_limit, max_per_tx));

        record
    }

    pub fn pay_service(
        env: Env,
        agent: Address,
        recipient: Address,
        service_id: String,
        amount: i128,
    ) -> bool {
        agent.require_auth();
        if amount <= 0 {
            panic!("amount must be positive");
        }

        let key = DataKey::Agent(agent.clone());
        let mut record: AgentRecord = env
            .storage()
            .persistent()
            .get(&key)
            .expect("agent not registered");

        let now = env.ledger().timestamp();
        if now >= record.window_start.saturating_add(DAY_SECONDS) {
            record.spent_today = 0;
            record.window_start = now;
        }

        let mut stats = Self::get_stats(env.clone());
        let projected = record.spent_today.saturating_add(amount);

        if amount > record.max_per_tx || projected > record.daily_limit {
            record.blocked_count += 1;
            record.last_tx_at = now;
            stats.total_blocked += 1;

            env.storage().persistent().set(&key, &record);
            env.storage()
                .persistent()
                .extend_ttl(&key, TTL_THRESHOLD, TTL_BUMP);
            env.storage().instance().set(&DataKey::Stats, &stats);
            env.storage()
                .instance()
                .extend_ttl(TTL_THRESHOLD, TTL_BUMP);

            env.events()
                .publish((symbol_short!("blocked"), agent), (service_id, amount));
            return false;
        }

        let token_addr: Address = env
            .storage()
            .instance()
            .get(&DataKey::Token)
            .expect("contract not initialized");
        let token_client = token::Client::new(&env, &token_addr);
        token_client.transfer(&agent, &recipient, &amount);

        record.spent_today = projected;
        record.total_spent = record.total_spent.saturating_add(amount);
        record.tx_count += 1;
        record.last_tx_at = now;

        stats.total_payments += 1;
        stats.total_volume = stats.total_volume.saturating_add(amount);

        env.storage().persistent().set(&key, &record);
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_BUMP);
        env.storage().instance().set(&DataKey::Stats, &stats);
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_BUMP);

        env.events()
            .publish((symbol_short!("paid"), agent), (service_id, amount));

        true
    }

    pub fn get_agent(env: Env, agent: Address) -> Option<AgentRecord> {
        let now = env.ledger().timestamp();
        env.storage()
            .persistent()
            .get::<DataKey, AgentRecord>(&DataKey::Agent(agent))
            .map(|mut rec| {
                if now >= rec.window_start.saturating_add(DAY_SECONDS) {
                    rec.spent_today = 0;
                }
                rec
            })
    }

    pub fn list_agents(env: Env) -> Vec<AgentRecord> {
        let now = env.ledger().timestamp();
        let list: Vec<Address> = env
            .storage()
            .persistent()
            .get(&DataKey::AgentList)
            .unwrap_or_else(|| Vec::new(&env));
        let mut out: Vec<AgentRecord> = Vec::new(&env);
        for addr in list.iter() {
            if let Some(mut rec) = env
                .storage()
                .persistent()
                .get::<DataKey, AgentRecord>(&DataKey::Agent(addr))
            {
                if now >= rec.window_start.saturating_add(DAY_SECONDS) {
                    rec.spent_today = 0;
                }
                out.push_back(rec);
            }
        }
        out
    }

    pub fn get_stats(env: Env) -> GlobalStats {
        env.storage()
            .instance()
            .get(&DataKey::Stats)
            .unwrap_or(GlobalStats {
                total_agents: 0,
                total_payments: 0,
                total_blocked: 0,
                total_volume: 0,
            })
    }

    pub fn get_token(env: Env) -> Address {
        env.storage()
            .instance()
            .get(&DataKey::Token)
            .expect("contract not initialized")
    }
}

#[cfg(test)]
mod test;
