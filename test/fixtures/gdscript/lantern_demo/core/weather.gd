extends Node
## The weather over the harbour, made once when the game starts.

signal wind_changed(speed)

const CALM := 2

var wind := CALM


func _ready() -> void:
	set_wind(CALM)


func set_wind(speed: int) -> void:
	wind = speed
	wind_changed.emit(speed)


func is_calm() -> bool:
	return wind <= CALM
