-- Graine du lead Sauron (lien monstro.fr/?g=<graine>), transmise à Stripe au checkout.
alter table user_profile add column if not exists graine text;
