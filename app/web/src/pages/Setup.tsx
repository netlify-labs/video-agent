import { Alert, Anchor, Button, Card, CopyButton, Group, Stack, Text } from '@mantine/core'
import { IconCheck, IconCopy } from '@tabler/icons-react'
import { $api } from '../api/client'
import { Mark, PageHeader } from '../components/bits'

const WORD = { ok: 'Done', fail: 'Needs fixing', warn: 'Recommended', unknown: 'Not checked' } as const
const STATE = { ok: 'ready', fail: 'failed', warn: 'idle', unknown: 'idle' } as const

// What a coding agent needs to fill in context/ from a clone of the deployment's repo. Keyed by check id.
const AGENT_PROMPTS: Record<string, string> = {
  context: `Set up the company context for my Video Agent deployment.

You are in a clone of my Video Agent repo (the GitHub repo my Netlify project deploys from). If you aren't, ask me for it and clone it first. The context/ folder still has the neutral default, and the agent that makes each video reads that folder first, so every video comes out unbranded.

Before you write anything:
1. Read context/README.md. It says what each file is for and which brand.json fields exist.
2. Ask me for my company name, my website, and any brand guide, logo files and fonts I have. If I only give you a website, read it and take the colours, fonts, logo and tone of voice from it. Don't invent brand facts: ask me about anything you can't find.

Then:
1. Rewrite context/BRAND.md as my brand guide: colours as hex values, typography, logo usage, tone of voice, motion style, do's and don'ts. Write short, concrete rules ("headlines are 96 px, white on #0b0d10, at most 6 words"), not adjectives. Remove the "video-agent:default" comment on its first line.
2. Put my logo in context/assets/ (SVG preferred), plus any fonts (WOFF2) I have the rights to use. Never add a file I don't have the rights to.
3. Update context/brand.json: set "name", "primaryColor" and "logo" (a path inside context/, such as "assets/logo.svg"), and remove "default": true. Only add the optional look fields from context/README.md if I ask for them.
4. If I tell you about my products, write context/PRODUCT.md: what the company and its products are, the names to use, and the claims I may and may not make.
5. Run "npm run build" and fix anything it reports.
6. Show me the diff. When I approve it, commit only the files under context/ and push to the branch Netlify deploys from.

If the repo is public or I'd rather keep my brand out of it, don't commit the brand. Follow "Keeping your brand out of the repo" in context/README.md instead: zip BRAND.md, brand.json and assets/, ask me where to host the zip, and tell me to set BRAND_ZIP_URL on the Netlify project and redeploy.

You're done when the production deploy has finished and the Company context line on the deployment's /setup page says "Customized."`,
}

function linkify(text: string) {
  return text.split(/(https:\/\/\S+)/g).map((p, i) =>
    p.startsWith('https://') ? (
      <Anchor key={i} href={p.replace(/[.,]$/, '')} target="_blank" c="var(--va-text)">
        {p}
      </Anchor>
    ) : (
      p
    ),
  )
}

export function SetupPage({ standalone = false }: { standalone?: boolean }) {
  const health = $api.useQuery('get', '/api/health', { params: { query: { fresh: '1' } } })
  const checks = health.data?.checks ?? []
  const left = checks.filter((c) => c.status === 'fail').length
  const body = (
    <div style={{ width: '100%', maxWidth: 1152 }}>
      {standalone ? (
        <Group gap={10} mb="lg">
          <Mark />
          <Text fw={600}>Video Agent</Text>
        </Group>
      ) : null}
      <PageHeader
        title="Setup"
        sub={
          health.isLoading
            ? 'Checking…'
            : health.data?.ready
              ? 'Everything needed is in place. People can make videos.'
              : `${left} ${left === 1 ? 'thing needs' : 'things need'} fixing before people can make videos.`
        }
      >
        <Button variant="default" loading={health.isFetching} onClick={() => void health.refetch()}>
          Check again
        </Button>
      </PageHeader>
      {health.isError ? (
        <Alert color="red" variant="light">
          The checks couldn't run. Is this the live production deploy?
        </Alert>
      ) : null}
      <div className="va-split">
        <Card>
          <Stack gap={0}>
            {checks.map((c, i) => (
              <div
                key={c.id}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 260fr) minmax(0, 452fr)',
                  gap: 16,
                  padding: '16px 0',
                  borderTop: i ? '1px solid var(--va-rule)' : 0,
                }}
              >
                <Group gap={10} wrap="nowrap" align="start">
                  <span
                    className="va-dot"
                    data-state={STATE[c.status]}
                    style={{ marginTop: 7 }}
                    aria-hidden
                  />
                  <div>
                    <Text fw={500}>{c.label}</Text>
                    <Text size="sm" c={c.status === 'fail' ? 'var(--va-negative)' : 'var(--va-faint)'}>
                      {WORD[c.status]}
                    </Text>
                  </div>
                </Group>
                <div>
                  <Text size="sm">{c.detail}</Text>
                  {c.fix && c.status !== 'ok' ? (
                    <Text size="sm" c="var(--va-muted)" mt={4}>
                      {linkify(c.fix)}
                    </Text>
                  ) : null}
                  {AGENT_PROMPTS[c.id] && c.status !== 'ok' ? (
                    <Group gap={10} mt={10}>
                      <CopyButton value={AGENT_PROMPTS[c.id] ?? ''} timeout={2000}>
                        {({ copied, copy }) => (
                          <Button
                            variant="default"
                            size="xs"
                            onClick={copy}
                            leftSection={copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                          >
                            {copied ? 'Copied' : 'Copy a prompt for your agent'}
                          </Button>
                        )}
                      </CopyButton>
                      <Text size="xs" c="var(--va-faint)">
                        Paste it into Claude Code, Codex or Cursor in a clone of your repo.
                      </Text>
                    </Group>
                  ) : null}
                </div>
              </div>
            ))}
          </Stack>
        </Card>
        <div className="va-rail">
          <Card>
            <Text fw={600} mb="sm">
              Changing a setting
            </Text>
            <Stack gap={10}>
              <Text size="sm" c="var(--va-muted)">
                Settings are environment variables on the Netlify project: RUNNER_API_TOKEN,
                ALLOWED_EMAIL_DOMAINS, ADMIN_EMAILS and MAX_ACTIVE_RUNS. Change one, then redeploy.
              </Text>
              <Text size="sm" c="var(--va-muted)">
                Brand and product context live in context/ in the repo. Push a change and new videos use it.
              </Text>
              <Text size="sm" c="var(--va-muted)">
                Identity (who can sign up, invites, email confirmation) is under Project configuration,
                Identity.
              </Text>
            </Stack>
          </Card>
          <Card>
            <Text fw={600} mb="sm">
              From a terminal
            </Text>
            <Text size="sm" c="var(--va-muted)" mb="sm">
              The same checks, plus creating the project and setting the variables:
            </Text>
            <code
              style={{
                display: 'block',
                background: 'var(--va-raised)',
                padding: '8px 12px',
                borderRadius: 2,
                fontSize: 13,
              }}
            >
              npm run setup
            </code>
          </Card>
        </div>
      </div>
      {standalone ? (
        <Anchor href="/" size="sm" c="var(--va-muted)" mt="lg" display="inline-block">
          Back to sign in
        </Anchor>
      ) : null}
    </div>
  )
  return standalone ? (
    <div className="va-column" style={{ paddingTop: 48, paddingBottom: 96 }}>
      {body}
    </div>
  ) : (
    body
  )
}
