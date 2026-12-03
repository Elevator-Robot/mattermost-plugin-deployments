package main

import (
	"net/http/httptest"
	"testing"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/plugin/plugintest"
	"github.com/stretchr/testify/require"
)

func fixture() (*model.Post, App) {
	app := App{Key: "example", Name: "Example", AppID: "dexample", ChannelID: "aaaaaaaaaaaaaaaaaaaaaaaaaa"}
	post := &model.Post{Id: model.NewId(), CreateAt: 1000, Props: model.StringInterface{
		"from_webhook": "true",
		"attachments": []any{map[string]any{
			"title_link": "https://us-east-1.console.aws.amazon.com/amplify/apps/dexample/branches/deploy%2Ffeature/deployments/42",
			"text":       "**Commit:** fix deployment\n\n| Step | Status | Duration |\n| BUILD | SUCCEED | 1m 2s |",
			"fields":     []any{map[string]any{"title": "Branch", "value": "deploy/feature"}, map[string]any{"title": "Deployment", "value": "#42"}, map[string]any{"title": "Status", "value": "SUCCEED"}},
		}},
	}}
	return post, app
}
func TestReportsValidateSourceAndParseSteps(t *testing.T) {
	p, a := fixture()
	r, ok := parseReport(p, a)
	require.True(t, ok)
	require.Equal(t, "deploy/feature", r.Branch)
	require.Len(t, r.Steps, 1)
	require.Equal(t, Step{"BUILD", "SUCCEED", "1m 2s"}, r.Steps[0])
	a.AppID = "other"
	_, ok = parseReport(p, a)
	require.False(t, ok)
	p, a = fixture()
	p.DeleteAt = 10
	_, ok = parseReport(p, a)
	require.False(t, ok)
	p, a = fixture()
	delete(p.Props, "from_webhook")
	_, ok = parseReport(p, a)
	require.False(t, ok)
	p, a = fixture()
	p.Props["attachments"].([]any)[0].(map[string]any)["title_link"] = "https://evil.example/amplify/apps/dexample/branches/deploy/feature/deployments/42"
	_, ok = parseReport(p, a)
	require.False(t, ok)
}
func TestLatestCollapsesProgressAndNeverRegressesTerminalStatus(t *testing.T) {
	rs := latest([]Report{
		{PostID: "start", Branch: "main", Job: "#1", Status: "RUNNING", Observed: 1},
		{PostID: "done", Branch: "main", Job: "#1", Status: "SUCCEED", Observed: 2},
		{PostID: "late", Branch: "main", Job: "#1", Status: "RUNNING", Observed: 3},
		{PostID: "other", Branch: "feature", Job: "#1", Status: "FAILED", Observed: 4},
	})
	require.Len(t, rs, 2)
	require.Equal(t, "other", rs[0].PostID)
	require.Equal(t, "done", rs[1].PostID)
}
func TestConfigRejectsDuplicatesAndUnsafeLinks(t *testing.T) {
	apps, err := parseApps(defaultApps)
	require.NoError(t, err)
	require.Empty(t, apps)
	_, err = parseApps(`[{"key":"x","name":"x","app_id":"id","channel_id":"aaaaaaaaaaaaaaaaaaaaaaaaaa","site_url":"javascript:alert(1)"}]`)
	require.Error(t, err)
	_, err = parseApps(`not json`)
	require.Error(t, err)
}
func TestHTTPRequiresAuthenticationAndChannelPermission(t *testing.T) {
	p := &Plugin{}
	_, app := fixture()
	p.apps = []App{app}
	api := &plugintest.API{}
	p.SetAPI(api)
	req := httptest.NewRequest("GET", "/reports?app=example", nil)
	w := httptest.NewRecorder()
	p.ServeHTTP(nil, w, req)
	require.Equal(t, 401, w.Code)
	req.Header.Set("Mattermost-User-ID", "user")
	api.On("HasPermissionToChannel", "user", app.ChannelID, model.PermissionReadChannel).Return(false)
	w = httptest.NewRecorder()
	p.ServeHTTP(nil, w, req)
	require.Equal(t, 404, w.Code)
	require.NotContains(t, w.Body.String(), "dexample")
	api.AssertNotCalled(t, "GetPostsForChannel")
}
func TestHTTPFailureIsNotSuccessfulEmptyHistory(t *testing.T) {
	p := &Plugin{}
	_, app := fixture()
	p.apps = []App{app}
	api := &plugintest.API{}
	p.SetAPI(api)
	api.On("HasPermissionToChannel", "user", app.ChannelID, model.PermissionReadChannel).Return(true)
	api.On("GetChannel", app.ChannelID).Return(&model.Channel{Name: "reports", TeamId: "team"}, nil)
	api.On("GetTeam", "team").Return(&model.Team{Name: "test"}, nil)
	api.On("GetPostsForChannel", app.ChannelID, 0, 100).Return((*model.PostList)(nil), &model.AppError{Message: "unavailable"})
	req := httptest.NewRequest("GET", "/reports?app=example", nil)
	req.Header.Set("Mattermost-User-ID", "user")
	w := httptest.NewRecorder()
	p.ServeHTTP(nil, w, req)
	require.Equal(t, 502, w.Code)
}
func TestSlashSummaryIsPrivate(t *testing.T) {
	p := &Plugin{}
	api := &plugintest.API{}
	p.SetAPI(api)
	response, err := p.ExecuteCommand(nil, &model.CommandArgs{Command: "/deployments help", UserId: "user"})
	require.Nil(t, err)
	require.Equal(t, model.CommandResponseTypeEphemeral, response.ResponseType)
	require.Contains(t, response.Text, "main menu")
}
