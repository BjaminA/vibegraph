"""Runs once each evening, after the desk closes."""
from clinic.services.reminders import remind
from clinic.support.clock import tomorrow


def main():
    day = tomorrow()
    print(f"{remind(day)} reminders sent for {day}")


if __name__ == "__main__":
    main()
