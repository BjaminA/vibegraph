# Files kept on the storage host, one folder per database.
offsite_put() {
  local file="$1" database="$2"
  ssh "$STORE_HOST" mkdir -p "dumps/$database"
  rsync --archive "$file" "$STORE_HOST:dumps/$database/"
}

offsite_list() {
  ssh "$STORE_HOST" ls -1 "dumps/$1" | sort
}

offsite_get() {
  local database="$1" name="$2" into="$3"
  rsync --archive "$STORE_HOST:dumps/$database/$name" "$into/"
}

offsite_drop() {
  ssh "$STORE_HOST" rm -f "dumps/$1/$2"
}
