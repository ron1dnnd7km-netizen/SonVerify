# sms-virtual-code

## Server configuration

Set `ADMIN_PASSWORD` in the server environment before using `/admin`. The admin login API returns a short-lived session token and refuses logins when this variable is not configured; do not use a hardcoded default password.

Number purchases are handled by `/api/numbers/request`. The server requires the signed-in account session, verifies the current provider price, checks and debits the balance, buys the activation, and saves it to the account.

Rental purchases use `/api/rentals/request` and the signed-in account session. The server verifies the provider price, charges the account balance, saves the rental, and returns rental details. The account rentals page loads saved rentals from `/api/rentals/:email`.

The Transactions page loads complete number, rental, deposit, withdrawal, and card history using the signed-in account session. It refreshes while the page is open and keeps the existing history layout.
