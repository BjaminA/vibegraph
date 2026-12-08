"""Send queued emails."""
import smtplib


def send_email(to, text):
    """Send one email."""
    with smtplib.SMTP("localhost") as s:
        s.sendmail("noreply@example.com", [to], text)


def main(mailer=None):
    """Drain the queue once."""
    send_email("ops@example.com", "queue drained")
    if mailer:
        mailer.send_email("audit@example.com", "queue drained")


if __name__ == "__main__":
    main()
