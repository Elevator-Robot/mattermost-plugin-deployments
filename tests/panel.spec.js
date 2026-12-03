import {test,expect} from '@playwright/test';
import {build} from 'esbuild';
import {readFile} from 'node:fs/promises';
import {apps,reports,html} from './fixtures.mjs';

async function mount(page,{empty=false,error=false}={}){
    const host=await build({entryPoints:['tests/host.jsx'],bundle:true,write:false,define:{'process.env.NODE_ENV':'"production"'}});
    const bundle=await readFile('dist/webapp/main.js','utf8');
    await page.route('http://deployments.test/**',async route=>{
        const u=new URL(route.request().url());
        if(u.pathname.endsWith('/apps'))await route.fulfill({json:{apps}});
        else if(u.pathname.endsWith('/reports')){
            if(error)await route.fulfill({status:502,json:{error:'Feed unavailable'}});
            else await route.fulfill({json:{app:apps.find(a=>a.key===u.searchParams.get('app')),reports:empty||u.searchParams.get('app')==='another'?[]:reports,checked:1795881700000,truncated:false}});
        }else await route.fulfill({contentType:'text/html',body:html});
    });
    await page.goto('http://deployments.test/');
    await page.addScriptTag({content:host.outputFiles[0].text});await page.addScriptTag({content:bundle});
    await page.getByRole('button',{name:'🚀 Deployments',exact:true}).click();
}
for(const width of [320,768,1440]){
    test(`browse, filter, and inspect deployments at ${width}px`,async({page})=>{
        await page.setViewportSize({width,height:1000});await mount(page);
        await expect(page.getByRole('heading',{name:'main · #42'})).toBeVisible();
        await page.getByRole('button',{name:/main · #42/}).click();
        await expect(page.getByRole('cell',{name:'VERIFY',exact:true})).toBeVisible();
        await expect(page.getByRole('link',{name:'Open report',exact:true})).toHaveAttribute('href','/_redirect/pl/p42');
        await page.getByLabel('Status',{exact:true}).selectOption('FAILED');
        await expect(page.getByRole('heading',{name:'main · #42'})).toHaveCount(0);
        await page.getByRole('button',{name:/deploy\/feature · #41/}).click();
        await page.getByText('Commit, failure context & report text',{exact:true}).click();
        await expect(page.getByText(/TypeScript compilation failed/)).toBeVisible();
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
        await page.screenshot({path:`dist/deployments-${width}.png`});
        await page.getByLabel('App',{exact:true}).selectOption('another');
        await expect(page.getByRole('heading',{name:'Waiting for the first report'})).toBeVisible();
        await expect(page.getByRole('link',{name:'Open report channel'})).toHaveAttribute('href','/team/channels/another');
    });
}
test('slash opens panel, app arguments pass to private server summary',async({page})=>{
    await mount(page);
    expect(await page.evaluate(()=>window.slashHook('/deployments',{}))).toEqual({});
    expect(await page.evaluate(()=>window.slashHook('/deployments example',{channel_id:'test'}))).toEqual({message:'/deployments example',args:{channel_id:'test'}});
    expect(await page.evaluate(()=>window.slashHook('/other',{}))).toEqual({message:'/other',args:{}});
});
test('failed request is distinct from empty history',async({page})=>{
    await mount(page,{error:true});
    await expect(page.getByRole('alert')).toContainText('Feed unavailable');
    await expect(page.getByRole('heading',{name:'Waiting for the first report'})).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Retry',exact:true})).toBeVisible();
});
