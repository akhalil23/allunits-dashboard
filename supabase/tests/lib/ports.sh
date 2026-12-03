# Shared by every suite's setup.sh. The suites listen on fixed local ports 55432-55699. On this machine outgoing
# connections may pick their source port from the same range, and a service then fails to start with "address
# already in use". reserve_test_ports moves outgoing connections below the range where it is allowed to;
# require_up makes a service that did not start a loud failure instead of a silent, misleading test result.
reserve_test_ports() { sysctl -qw net.ipv4.ip_local_port_range="16000 55000" 2>/dev/null || true; }
require_up() { # name url [name url ...]
  local bad=0
  while [ $# -ge 2 ]; do
    local code=000
    for i in $(seq 1 240); do code=$(curl -s -o /dev/null -w '%{http_code}' "$2"); [ "$code" = 200 ] && break; sleep 0.5; done
    [ "$code" = 200 ] || { echo "SERVICE NOT RUNNING: $1 ($2 answered $code)"; bad=1; }
    shift 2
  done
  return $bad
}
