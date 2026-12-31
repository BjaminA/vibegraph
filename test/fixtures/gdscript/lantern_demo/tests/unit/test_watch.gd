extends RefCounted


func test_check():
	var watch: Watch = Watch.new()
	assert(watch.check(Lamp.make(1)))
