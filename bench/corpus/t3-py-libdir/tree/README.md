# acme-billing

Accounts and charges for the acme service. The package lives in `lib/acme`;
install it with `pip install -e .[test]` and run the tests with `pytest`.

## Command line

```
acme [--data FILE] open ACCOUNT --owner NAME [--balance AMOUNT]
acme [--data FILE] balance ACCOUNT
acme [--data FILE] list
acme [--data FILE] history ACCOUNT
```

`--data` names the JSON file that holds every account and the charge log
(default `acme.json` in the current folder). Amounts are written like `12.50`
and kept as whole cents.

## Layout

- `lib/acme/money.py`: parsing and formatting amounts.
- `lib/acme/accounts.py`: the `Account` record.
- `lib/acme/store.py`: loading and saving the data file.
- `lib/acme/billing.py`: charging an account.
- `lib/acme/api/`: the operations a client calls.
- `lib/acme/cli.py`: the command line.
