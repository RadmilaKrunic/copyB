#!/bin/bash
# Process a single agent template file.
#
# Usage:
#   CLAUDBOARD_TEMPLATE_DIR=<dir> bash process_agent.sh
#   bash process_agent.sh <template-dir> [output-dir]
#
# <template-dir>: the claudboard plugin's
#   skills/claudboard-workflow/references/feature-workflow.template/agents folder
#   (inside your ~/.claude/plugins/cache/claudboard/... install).
# [output-dir]: defaults to this script's own folder
#   (.claude/skills/feature-workflow/agents), so it works from any clone.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TEMPLATE_DIR="${1:-${CLAUDBOARD_TEMPLATE_DIR:-}}"
OUTPUT_DIR="${2:-${CLAUDBOARD_AGENTS_OUTPUT_DIR:-$SCRIPT_DIR}}"

if [ -z "$TEMPLATE_DIR" ]; then
    echo "error: template dir not set; pass it as the first argument or set CLAUDBOARD_TEMPLATE_DIR" >&2
    exit 1
fi
if [ ! -d "$TEMPLATE_DIR" ]; then
    echo "error: template dir not found: $TEMPLATE_DIR" >&2
    exit 1
fi
mkdir -p "$OUTPUT_DIR"

PREAMBLE="You are a scoped sub-agent. Execute the action specified by the \`action\`
field of the INPUT CONTEXT block your caller provides. Your tool access is
limited by the frontmatter \`allowedTools\` — do not attempt tool calls outside
that set. When done, emit a single JSON result block as your final output;
emit nothing after it so the caller can parse it reliably."

CONTEXT_LOADING="Before doing your specific work, load THIS repo's context.
Read in this order:

1. \`CLAUDE.md\` at the root — stack, conventions, base package, DI/logging/test pattern
2. \`.claude/rules/*.md\` — \`paths:\` frontmatter tells you which rules apply to each file
3. \`.claude/memories/\` — cross-service/ecosystem context
4. \`.claude/skills/\` — list project skills; follow their recipes if relevant

If any file is missing, note it in \`risks\` (or \`openQuestions\` if this agent
emits that field) and continue with what's available."

process_file() {
    local input="$1"
    local output="$2"
    
    # Read template
    content=$(cat "$input")
    
    # Remove IF blocks
    content=$(echo "$content" | perl -0777 -pe 's/<!-- IF \w+ -->.*?<!-- ENDIF -->//gs')
    
    # Expand INCLUDE directives
    # (perl, not sed: the included blocks span several lines)
    content=$(echo "$content" | PREAMBLE="$PREAMBLE" CONTEXT_LOADING="$CONTEXT_LOADING" perl -0777 -pe '
        s/\{\{INCLUDE references\/agent-preamble\.md\}\}/$ENV{PREAMBLE}/g;
        s/\{\{INCLUDE references\/agent-context-loading\.md\}\}/$ENV{CONTEXT_LOADING}/g')
    
    # Replace variables
    content=$(echo "$content" | sed 's/{{PROJECT_NAME}}/bassnext.web/g')
    content=$(echo "$content" | sed 's/{{REPO_NAME}}/bassnext.web/g')
    content=$(echo "$content" | sed 's/{{STACK_NAME}}/React 19 + TypeScript + Vite/g')
    content=$(echo "$content" | sed 's/{{TEST_FRAMEWORK}}/Vitest + @testing-library\/react/g')
    content=$(echo "$content" | sed 's/{{BASE_PACKAGE}}//g')
    content=$(echo "$content" | sed 's/{{BUILD_CMD}}/npm run build/g')
    content=$(echo "$content" | sed 's/{{TEST_CMD}}/npm run test/g')
    content=$(echo "$content" | sed 's/{{LINT_CMD}}/npm run lint/g')
    content=$(echo "$content" | sed 's/{{TICKET_PREFIX}}/PTBASS/g')
    content=$(echo "$content" | sed 's/{{REPO_OR_SERVICE_LABEL}}/repo/g')
    content=$(echo "$content" | sed 's/{{STACK_REMINDERS}}//g')
    content=$(echo "$content" | sed 's/{{BASE_PACKAGE_PATH}}/src/g')
    
    echo "$content" > "$output"
}

# Process git-agent first (simpler, no reviewer-protocol)
process_file "$TEMPLATE_DIR/git-agent.md.template" "$OUTPUT_DIR/git-agent.md"
echo "Processed git-agent.md"
