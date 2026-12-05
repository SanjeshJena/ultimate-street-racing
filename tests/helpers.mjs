let failed = 0, passed = 0;
export function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  ok ? passed++ : failed++;
}
export function finish(label) {
  console.log(`\n${label}: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
