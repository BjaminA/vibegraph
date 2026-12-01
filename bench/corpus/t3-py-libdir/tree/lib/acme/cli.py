"""The acme command line: `acme [--data FILE] <command> ...`."""

import argparse
import sys

from acme.api import handlers
from acme.api.errors import ApiError
from acme.money import AmountError, format_amount, parse_amount
from acme.store import DEFAULT_PATH, Store


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="acme", description="Accounts and charges.")
    parser.add_argument("--data", default=DEFAULT_PATH, help="the data file (default: %(default)s)")
    sub = parser.add_subparsers(dest="command", required=True)

    opened = sub.add_parser("open", help="open an account")
    opened.add_argument("account")
    opened.add_argument("--owner", required=True)
    opened.add_argument("--balance", default="0", help="the opening balance, like 100.00")

    balance = sub.add_parser("balance", help="show an account's balance")
    balance.add_argument("account")

    sub.add_parser("list", help="list every account")

    history = sub.add_parser("history", help="the charges made to an account")
    history.add_argument("account")
    return parser


def cmd_open(store: Store, args, out) -> None:
    balance = parse_amount(args.balance, allow_zero=True)
    handlers.open_account(store, args.account, args.owner, balance)
    store.save()
    print(f"opened {args.account} with {format_amount(balance)}", file=out)


def cmd_balance(store: Store, args, out) -> None:
    info = handlers.get_balance(store, args.account)
    print(f"{info['account']} {format_amount(info['balance'])}", file=out)


def cmd_list(store: Store, args, out) -> None:
    for account in sorted(store.accounts.values(), key=lambda a: a.id):
        state = " (closed)" if account.closed else ""
        print(f"{account.id} {account.owner} {format_amount(account.balance)}{state}", file=out)


def cmd_history(store: Store, args, out) -> None:
    for entry in handlers.list_charges(store, args.account):
        print(f"{entry['at']} {format_amount(entry['amount'])} by {entry['actor']}", file=out)


COMMANDS = {
    "open": cmd_open,
    "balance": cmd_balance,
    "list": cmd_list,
    "history": cmd_history,
}


def main(argv=None, out=None) -> int:
    out = out or sys.stdout
    args = build_parser().parse_args(argv)
    store = Store.load(args.data)
    try:
        COMMANDS[args.command](store, args, out)
    except (ApiError, AmountError) as e:
        print(f"acme: {e}", file=sys.stderr)
        return 1
    return 0
