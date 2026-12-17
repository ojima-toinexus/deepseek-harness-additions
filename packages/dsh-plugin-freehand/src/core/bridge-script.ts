export const BRIDGE_SCRIPT_VERSION = "freehand-tools 1"

export const BRIDGE_SCRIPT = `#!/bin/bash
url=$FREEHAND_TOOLS_URL
ticket=$FREEHAND_TOOLS_TICKET
if [ -z "$url" ] || [ -z "$ticket" ]; then
	printf 'freehand-tools: the tools bridge is not open for this command\\n' >&2
	exit 1
fi
IFS=: read -r host port <<EOF
$url
EOF
op=$1
name=
body=
case $op in
	list)
		[ $# -eq 1 ] || { printf 'usage: freehand-tools list\\n' >&2; exit 2; }
		;;
	schema)
		[ $# -eq 2 ] || { printf 'usage: freehand-tools schema <tool>\\n' >&2; exit 2; }
		name=$2
		;;
	call)
		[ $# -ge 2 ] || { printf 'usage: freehand-tools call <tool> JSON\\n' >&2; exit 2; }
		name=$2
		if [ $# -ge 3 ]; then
			if [ "$3" = "-" ]; then body=$(cat); else body=$3; fi
		else
			body='{}'
		fi
		;;
	*)
		printf 'usage: freehand-tools list|schema|call\\n' >&2
		exit 2
		;;
esac
exec 3<>"/dev/tcp/$host/$port" || { printf 'freehand-tools: the harness is not reachable\\n' >&2; exit 1; }
trap '' PIPE
{
	printf 'freehand-tools 1\\nticket: %s\\nop: %s\\n' "$ticket" "$op"
	if [ "$op" = call ]; then
		printf 'name: %s\\nlength: %s\\n\\n%s' "$name" "$(printf '%s' "$body" | wc -c | tr -d ' ')" "$body"
	else
		if [ "$op" = schema ]; then printf 'name: %s\\n' "$name"; fi
		printf '\\n'
	fi
} >&3
trap - PIPE
if ! read -r status rest <&3; then
	printf 'freehand-tools: no answer from the harness\\n' >&2
	exit 1
fi
cat <&3
case $status in
	'#ok') exit 0 ;;
	'#fail')
		if [ -n "$rest" ] && [ "$rest" -ge 1 ] 2>/dev/null; then exit "$rest"; else exit 1; fi
		;;
	*) exit 1 ;;
esac
`
