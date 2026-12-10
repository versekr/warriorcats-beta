# Account API setup

The browser must never receive the Firebase service-account key. Deploy this
Node service as a Render web service and add the following private environment
variables in its dashboard:

- `FIREBASE_DATABASE_URL`: the Realtime Database URL for this Firebase project.
- `FIREBASE_SERVICE_ACCOUNT_JSON`: the complete service-account JSON.
- `ADMIN_LOGIN`: reserve the owner's lowercase game login here before the
  first player registers. That account is created with the leader role.

Set `window.ACCOUNT_API_URL` in the root `account-config.js` to the deployed
HTTPS service URL. Enable Firebase Authentication and add the game's hosting
domain under its authorized domains, then publish the root `database.rules.json`
contents as the Realtime Database rules.

Register the owner account first, before inviting testers. The owner can then
open the profile page and use the owner panel to permanently delete and ban an
account. The owner account also receives the leader role for in-game role
management.

Old test accounts using the former client-side password hash are not migrated.
Remove those records from `accounts` before enabling the new rules.
