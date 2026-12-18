# Community P2P Voice UI

## Current implementation boundary

The Community portal now has an audio-only peer-to-peer voice panel for members who have already joined an open room. The browser requests microphone access only after the member selects Join voice. The page never requests camera access, records media, uploads audio, or routes audio through Supabase.

## Signaling and admission

- Each browser obtains a random UUID peer identifier. The raw Pi UID is not included in signaling messages.
- A server-side community_join_voice_room RPC validates the trusted Pi OIDC identity and active room membership, and reserves a short-lived participant slot.
- Signaling uses a private Realtime Broadcast topic named community:voice:<room UUID>.
- Signaling payloads are limited to hello/ack, offer, answer, ICE candidate and leave messages. SDP and ICE payloads are size-bounded and recipient-scoped.
- The lexicographically smaller peer UUID creates the WebRTC offer. This deterministic rule avoids simultaneous offer glare in the small mesh.
- The browser renews its 30-minute admission reservation periodically and releases it when the member leaves or the component is removed.
- The database enforces a maximum of four concurrent reservations per room.

## Network and service limitations

This implementation uses direct WebRTC with a public STUN service and deliberately does not include a TURN relay or SFU. It is a free-first pilot, not a promise of connectivity on every NAT/firewall combination. Some networks will not permit a direct peer path; those members must receive an explicit connection error rather than silently moving audio to a paid relay. A later SFU/TURN design requires a separate cost, privacy, capacity and security decision.

## Rollout gate

The UI stays behind the existing Pi-to-Supabase OIDC identity bridge. It cannot become usable until the Supabase Custom OIDC provider, production signing key, issuer registration and real Pi-session Broadcast tests have passed. Development schema tests do not authorize applying Community migrations to Mainnet.
