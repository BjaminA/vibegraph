extends RefCounted
## Loaded at run time by its path.


static func price(name: String) -> int:
	return 4 if name == "oil" else 1
