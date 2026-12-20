#![cfg(test)]

use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger as _},
    token::{Client as TokenClient, StellarAssetClient},
    Address, Env, String,
};

fn setup(
    env: &Env,
) -> (
    PulraAgentGuardClient<'_>,
    Address,
    Address,
    TokenClient<'_>,
) {
    env.mock_all_auths();

    let admin = Address::generate(env);
    let agent = Address::generate(env);
    let recipient = Address::generate(env);
    let token_admin = Address::generate(env);

    let sac = env.register_stellar_asset_contract_v2(token_admin);
    let token_id = sac.address();
    let sac_admin = StellarAssetClient::new(env, &token_id);
    sac_admin.mint(&agent, &200_000_000); // 20 XLM in stroops

    let contract_id = env.register(PulraAgentGuard, ());
    let client = PulraAgentGuardClient::new(env, &contract_id);
    client.init(&admin, &token_id);

    let token_client = TokenClient::new(env, &token_id);
    (client, agent, recipient, token_client)
}

#[test]
fn allows_payment_at_exact_limits_and_tracks_stats() {
    let env = Env::default();
    let (client, agent, recipient, token) = setup(&env);

    client.register_agent(
        &agent,
        &String::from_str(&env, "Boundary Bot"),
        &30_000_000, // 3 XLM daily
        &20_000_000, // 2 XLM max per tx
    );

    assert!(client.pay_service(
        &agent,
        &recipient,
        &String::from_str(&env, "svc-a"),
        &20_000_000,
    ));
    assert!(env.auths().iter().any(|(addr, _)| addr == &agent));

    // Exact remaining daily allowance (1 XLM -> total 3 XLM)
    assert!(client.pay_service(
        &agent,
        &recipient,
        &String::from_str(&env, "svc-b"),
        &10_000_000,
    ));

    assert_eq!(token.balance(&recipient), 30_000_000);
    let stats = client.get_stats();
    assert_eq!(stats.total_agents, 1);
    assert_eq!(stats.total_payments, 2);
    assert_eq!(stats.total_blocked, 0);
    assert_eq!(stats.total_volume, 30_000_000);
}

#[test]
fn blocks_per_tx_and_daily_overspend_without_transferring() {
    let env = Env::default();
    let (client, agent, recipient, token) = setup(&env);

    client.register_agent(
        &agent,
        &String::from_str(&env, "Guarded Bot"),
        &30_000_000,
        &20_000_000,
    );

    // Exceeds max_per_tx (2.1 XLM > 2 XLM)
    assert!(!client.pay_service(
        &agent,
        &recipient,
        &String::from_str(&env, "deep-audit"),
        &21_000_000,
    ));
    assert_eq!(token.balance(&recipient), 0);

    // Valid payment (2 XLM)
    assert!(client.pay_service(
        &agent,
        &recipient,
        &String::from_str(&env, "pulse"),
        &20_000_000,
    ));

    // Exceeds daily limit (2 + 1.5 > 3 XLM)
    assert!(!client.pay_service(
        &agent,
        &recipient,
        &String::from_str(&env, "telemetry"),
        &15_000_000,
    ));
    assert_eq!(token.balance(&recipient), 20_000_000);

    let rec = client.get_agent(&agent).unwrap();
    assert_eq!(rec.tx_count, 1);
    assert_eq!(rec.blocked_count, 2);
    assert_eq!(rec.spent_today, 20_000_000);
}

#[test]
fn resets_daily_window_after_24_hours() {
    let env = Env::default();
    let (client, agent, recipient, _) = setup(&env);

    client.register_agent(
        &agent,
        &String::from_str(&env, "Rolling Bot"),
        &20_000_000,
        &20_000_000,
    );

    assert!(client.pay_service(
        &agent,
        &recipient,
        &String::from_str(&env, "day-1"),
        &20_000_000,
    ));
    assert!(!client.pay_service(
        &agent,
        &recipient,
        &String::from_str(&env, "day-1-extra"),
        &1_000_000,
    ));

    env.ledger().with_mut(|li| {
        li.timestamp += DAY_SECONDS;
    });

    assert!(client.pay_service(
        &agent,
        &recipient,
        &String::from_str(&env, "day-2"),
        &20_000_000,
    ));
    let rec = client.get_agent(&agent).unwrap();
    assert_eq!(rec.tx_count, 2);
    assert_eq!(rec.blocked_count, 1);
    assert_eq!(rec.total_spent, 40_000_000);
}

#[test]
#[should_panic(expected = "invalid spending limits")]
fn rejects_max_per_tx_above_daily_limit() {
    let env = Env::default();
    let (client, agent, _, _) = setup(&env);

    client.register_agent(
        &agent,
        &String::from_str(&env, "Bad Bot"),
        &10_000_000,
        &20_000_000,
    );
}