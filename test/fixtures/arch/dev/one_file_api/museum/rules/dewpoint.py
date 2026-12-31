import math

B = 17.62
C = 243.12


def dew_point(celsius: float, humidity: float) -> float:
    """The temperature at which water would settle, by the Magnus formula."""
    gamma = math.log(humidity / 100) + B * celsius / (C + celsius)
    return round(C * gamma / (B - gamma), 1)
