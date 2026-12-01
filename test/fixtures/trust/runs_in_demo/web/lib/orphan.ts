import dayjs from "dayjs";

export function unused(): string {
  return dayjs().format("YYYY");
}
