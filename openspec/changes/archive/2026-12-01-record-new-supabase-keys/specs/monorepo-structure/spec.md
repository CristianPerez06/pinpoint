## ADDED Requirements

### Requirement: Applications ship only the publishable database key, and the legacy keys stay disabled

The database key every application ships SHALL be the publishable key. A request
carrying it and no session acts as the unauthenticated database role; a request
carrying it with a session acts as the authenticated role. Row-level security, not the
key, is the boundary in both cases.

The legacy JWT-format keys (`anon` and `service_role`) SHALL remain disabled on the
hosted project. Re-enabling them SHALL happen only to recover a client that cannot yet
use the publishable key, and SHALL be reversed once that client is replaced.

No application SHALL ship a secret key or a `service_role` key, in any build or
configuration that can reach an installed app or a loaded page. Both bypass row-level
security entirely, so one shipped in a client gives anyone who extracts it every row
of every table.

Every document that tells a contributor which key to use, or warns against a key,
SHALL name the key by its current form: the publishable key (`sb_publishable_…`) as
the one to use, and the secret key (`sb_secret_…`) together with the legacy
`service_role` key as the ones never to ship.

#### Scenario: An application is configured

- **WHEN** a contributor fills in an application's configuration
- **THEN** the database key they supply is the publishable key
- **AND** the application works against the hosted project without the legacy keys
  enabled

#### Scenario: A client still sends a legacy key

- **WHEN** a request carrying a legacy JWT-format key reaches the hosted project
- **THEN** the request is refused
- **AND** the fix is to rebuild that client with the publishable key, not to
  re-enable the legacy keys for good

#### Scenario: A key that bypasses access control is offered to a client

- **WHEN** a secret key or a `service_role` key is proposed for any application's
  public configuration or any module that can reach a client
- **THEN** the change is rejected
- **AND** the key is kept to server-only code, under a name with no public prefix
