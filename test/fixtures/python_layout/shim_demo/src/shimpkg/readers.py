"""Where the fetchers live now."""


class Base:
    def ping(self):
        return "pong"


class FolderReader(Base):
    def __init__(self, root):
        self.root = root

    def read(self, url):
        return f"{self.root}/{url}"


def stash(root, target, dry_run=False):
    return [root, target, dry_run]
