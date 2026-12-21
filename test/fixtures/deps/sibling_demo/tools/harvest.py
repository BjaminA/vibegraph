"""A script in tools/ importing its siblings by bare name, as a script may."""
import archive
from archive import save
import absent_pkg_zz
from declared_pkg_zz import thing


def run():
    archive.save()
    save()
    thing()
