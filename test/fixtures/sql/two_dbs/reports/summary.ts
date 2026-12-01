// Another package, reading a database this project's DDL does not define:
// no finding.
export async function salesTotal(pool: any) {
  return pool.query("SELECT sum(total) AS total FROM sales");
}
