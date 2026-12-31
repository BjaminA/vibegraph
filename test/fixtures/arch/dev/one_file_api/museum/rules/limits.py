CELSIUS = (16.0, 25.0)
HUMIDITY = (40.0, 60.0)


def breaches(celsius: float, humidity: float) -> list[str]:
    """Which of a room's limits a measurement is outside."""
    out = []
    if not CELSIUS[0] <= celsius <= CELSIUS[1]:
        out.append("temperature")
    if not HUMIDITY[0] <= humidity <= HUMIDITY[1]:
        out.append("humidity")
    return out
