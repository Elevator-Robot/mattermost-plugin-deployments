package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/plugin"
)

const defaultApps = `[]`

type App struct {
	Key        string `json:"key"`
	Name       string `json:"name"`
	AppID      string `json:"app_id"`
	ChannelID  string `json:"channel_id"`
	SiteURL    string `json:"site_url"`
	ChannelURL string `json:"channel_url"`
}
type Step struct {
	Name     string `json:"name"`
	Status   string `json:"status"`
	Duration string `json:"duration"`
}
type Report struct {
	PostID     string            `json:"post_id"`
	Job        string            `json:"job"`
	Branch     string            `json:"branch"`
	Status     string            `json:"status"`
	Fields     map[string]string `json:"fields"`
	Steps      []Step            `json:"steps"`
	Body       string            `json:"body"`
	ConsoleURL string            `json:"console_url"`
	Observed   int64             `json:"observed"`
	Received   int64             `json:"received"`
}
type Result struct {
	App       App      `json:"app"`
	Reports   []Report `json:"reports"`
	Truncated bool     `json:"truncated"`
	Checked   int64    `json:"checked"`
}
type Plugin struct {
	plugin.MattermostPlugin
	mu   sync.RWMutex
	apps []App
}

func parseApps(raw string) ([]App, error) {
	var apps []App
	if err := json.Unmarshal([]byte(raw), &apps); err != nil {
		return nil, fmt.Errorf("Apps must be a JSON array")
	}
	if len(apps) > 20 {
		return nil, fmt.Errorf("configure at most 20 apps")
	}
	keys := map[string]bool{}
	for _, a := range apps {
		if !regexp.MustCompile(`^[a-z0-9-]{1,40}$`).MatchString(a.Key) || keys[a.Key] || a.Name == "" || len(a.Name) > 100 ||
			!regexp.MustCompile(`^[a-z0-9]{1,20}$`).MatchString(a.AppID) || !model.IsValidId(a.ChannelID) {
			return nil, fmt.Errorf("invalid or duplicate app configuration")
		}
		if a.SiteURL != "" {
			u, e := url.Parse(a.SiteURL)
			if e != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
				return nil, fmt.Errorf("site_url must be a public HTTPS URL")
			}
		}
		keys[a.Key] = true
	}
	return apps, nil
}
func (p *Plugin) OnConfigurationChange() error {
	cfg := struct{ Apps string }{Apps: defaultApps}
	if err := p.API.LoadPluginConfiguration(&cfg); err != nil {
		return err
	}
	apps, err := parseApps(cfg.Apps)
	if err != nil {
		return err
	}
	p.mu.Lock()
	p.apps = apps
	p.mu.Unlock()
	return nil
}
func (p *Plugin) OnActivate() error {
	if err := p.OnConfigurationChange(); err != nil {
		return err
	}
	return p.API.RegisterCommand(&model.Command{
		Trigger: "deployments", AutoComplete: true, AutoCompleteDesc: "Open deployment reports or show a latest-status summary",
		AutoCompleteHint: "[app | help]", DisplayName: "Deployments",
	})
}
func (p *Plugin) visibleApps(user string) []App {
	p.mu.RLock()
	apps := append([]App(nil), p.apps...)
	p.mu.RUnlock()
	visible := []App{}
	for _, a := range apps {
		if p.API.HasPermissionToChannel(user, a.ChannelID, model.PermissionReadChannel) {
			channel, err := p.API.GetChannel(a.ChannelID)
			if err != nil {
				continue
			}
			team, err := p.API.GetTeam(channel.TeamId)
			if err != nil {
				continue
			}
			a.ChannelURL = "/" + url.PathEscape(team.Name) + "/channels/" + url.PathEscape(channel.Name)
			visible = append(visible, a)
		}
	}
	return visible
}

var statusPattern = regexp.MustCompile(`^(CREATED|PENDING|PROVISIONING|RUNNING|CANCELLING|CANCELLED|FAILED|SUCCEED)$`)
var jobPattern = regexp.MustCompile(`^#[0-9]+$`)
var unescape = regexp.MustCompile("\\\\([\\\\`*_{}\\[\\]<>!|])")

func text(s string) string { return unescape.ReplaceAllString(s, "$1") }

func parseReport(post *model.Post, app App) (Report, bool) {
	if post.DeleteAt != 0 || fmt.Sprint(post.GetProp("from_webhook")) != "true" {
		return Report{}, false
	}
	encoded, err := json.Marshal(post.GetProp("attachments"))
	if err != nil {
		return Report{}, false
	}
	var attachments []struct {
		TitleLink string `json:"title_link"`
		Text      string `json:"text"`
		Fields    []struct {
			Title string `json:"title"`
			Value string `json:"value"`
		} `json:"fields"`
	}
	if json.Unmarshal(encoded, &attachments) != nil {
		return Report{}, false
	}
	for _, a := range attachments {
		u, e := url.Parse(a.TitleLink)
		if e != nil || u.Scheme != "https" || u.Host != "us-east-1.console.aws.amazon.com" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
			continue
		}
		prefix := "/amplify/apps/" + app.AppID + "/branches/"
		if !strings.HasPrefix(u.Path, prefix) || !strings.Contains(u.Path, "/deployments/") {
			continue
		}
		fields := map[string]string{}
		for _, f := range a.Fields {
			fields[f.Title] = text(f.Value)
		}
		if !statusPattern.MatchString(fields["Status"]) || !jobPattern.MatchString(fields["Deployment"]) || fields["Branch"] == "" {
			continue
		}
		expected := prefix + fields["Branch"] + "/deployments/" + strings.TrimPrefix(fields["Deployment"], "#")
		if u.Path != expected {
			continue
		}
		r := Report{PostID: post.Id, Job: fields["Deployment"], Branch: fields["Branch"], Status: fields["Status"],
			Fields: fields, Body: a.Text, ConsoleURL: a.TitleLink, Received: post.CreateAt, Observed: post.CreateAt, Steps: []Step{}}
		if observed, e := time.Parse("2006-01-02 15:04:05 UTC", fields["Observed"]); e == nil {
			r.Observed = observed.UnixMilli()
		}
		for _, line := range strings.Split(a.Text, "\n") {
			if !strings.HasPrefix(line, "|") {
				continue
			}
			parts := strings.Split(line, "|")
			if len(parts) == 5 && statusPattern.MatchString(strings.TrimSpace(parts[2])) {
				r.Steps = append(r.Steps, Step{text(strings.TrimSpace(parts[1])), strings.TrimSpace(parts[2]), strings.TrimSpace(parts[3])})
			}
		}
		return r, true
	}
	return Report{}, false
}
func terminal(s string) bool { return s == "SUCCEED" || s == "FAILED" || s == "CANCELLED" }
func latest(reports []Report) []Report {
	jobs := map[string]Report{}
	for _, r := range reports {
		key := r.Branch + "\x00" + r.Job
		old, exists := jobs[key]
		if !exists || (!terminal(old.Status) && terminal(r.Status)) ||
			(terminal(old.Status) == terminal(r.Status) && (r.Observed > old.Observed || r.Observed == old.Observed && r.Received > old.Received)) {
			jobs[key] = r
		}
	}
	out := []Report{}
	for _, r := range jobs {
		out = append(out, r)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Observed == out[j].Observed {
			return out[i].Received > out[j].Received
		}
		return out[i].Observed > out[j].Observed
	})
	return out
}
func (p *Plugin) reports(app App) (Result, error) {
	out := Result{App: app, Reports: []Report{}, Checked: time.Now().UnixMilli()}
	for page := 0; page < 10; page++ {
		posts, err := p.API.GetPostsForChannel(app.ChannelID, page, 100)
		if err != nil {
			return out, fmt.Errorf("could not read deployment reports")
		}
		for _, post := range posts.Posts {
			if r, ok := parseReport(post, app); ok {
				out.Reports = append(out.Reports, r)
			}
		}
		if len(posts.Order) < 100 {
			break
		}
		out.Truncated = page == 9
	}
	out.Reports = latest(out.Reports)
	return out, nil
}
func jsonResponse(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
func (p *Plugin) ServeHTTP(_ *plugin.Context, w http.ResponseWriter, r *http.Request) {
	user := r.Header.Get("Mattermost-User-ID")
	if user == "" {
		jsonResponse(w, 401, map[string]string{"error": "Sign in to view deployments."})
		return
	}
	if r.Method != "GET" {
		jsonResponse(w, 405, map[string]string{"error": "Method not allowed."})
		return
	}
	apps := p.visibleApps(user)
	if r.URL.Path == "/apps" {
		jsonResponse(w, 200, map[string]any{"apps": apps})
		return
	}
	if r.URL.Path == "/reports" {
		for _, app := range apps {
			if app.Key != r.URL.Query().Get("app") {
				continue
			}
			result, err := p.reports(app)
			if err != nil {
				jsonResponse(w, 502, map[string]string{"error": err.Error()})
				return
			}
			jsonResponse(w, 200, result)
			return
		}
		jsonResponse(w, 404, map[string]string{"error": "App unavailable or you do not have access to its reports."})
		return
	}
	jsonResponse(w, 404, map[string]string{"error": "Not found."})
}
func (p *Plugin) ExecuteCommand(_ *plugin.Context, args *model.CommandArgs) (*model.CommandResponse, *model.AppError) {
	reply := func(s string) (*model.CommandResponse, *model.AppError) {
		return &model.CommandResponse{ResponseType: model.CommandResponseTypeEphemeral, Text: s}, nil
	}
	parts := strings.Fields(args.Command)
	if len(parts) > 2 || len(parts) == 2 && parts[1] == "help" {
		return reply("**Deployments:** open **Deployments** in the main menu or the channel-header 🚀 button. Use `/deployments app-key` for a private status summary. Reports show the latest received snapshot, not a direct AWS refresh.")
	}
	apps := p.visibleApps(args.UserId)
	if len(apps) == 0 {
		return reply("No configured deployment apps are available to your account.")
	}
	key := ""
	if len(parts) == 2 {
		key = parts[1]
	}
	if key == "" && len(apps) > 1 {
		lines := []string{"Choose an app:"}
		for _, a := range apps {
			lines = append(lines, "`/deployments "+a.Key+"`")
		}
		return reply(strings.Join(lines, "\n"))
	}
	for _, app := range apps {
		if key != "" && key != app.Key {
			continue
		}
		result, err := p.reports(app)
		if err != nil {
			return reply("Could not load deployment reports. Try again.")
		}
		if len(result.Reports) == 0 {
			return reply("No deployment reports have arrived for " + app.Name + " yet. Open the Deployments panel to refresh or check the report channel.")
		}
		lines := []string{"**Latest deployment reports**"}
		for i, r := range result.Reports {
			if i == 5 {
				break
			}
			safe := strings.NewReplacer("@", "@\u200b", "`", "").Replace(r.Branch)
			lines = append(lines, fmt.Sprintf("- `%s` %s — **%s** · %s · [Report](/_redirect/pl/%s)", safe, r.Job, r.Status, r.Fields["Duration"], r.PostID))
		}
		lines = append(lines, "Open **Deployments** from the main menu for steps and details. These are received snapshots.")
		return reply(strings.Join(lines, "\n"))
	}
	return reply("App unavailable. Use `/deployments` to see available apps.")
}
func main() { plugin.ClientMain(&Plugin{}) }
