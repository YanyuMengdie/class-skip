import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it} from 'vitest';
import {formatNote} from './NoteContent';

function read(text:string){
  const result=formatNote(text,'讲义笔记');
  return {...result,html:renderToStaticMarkup(<>{result.body}</>)};
}

describe('classroom study handouts',()=>{
  it('retains numbered section titles once, including copied formatting and subsequent lists',()=>{
    const {title,html,plain}=read('<h3><b>2. 三大核心实验发现</b></h3><p>对比**“共情”**与**慈悲**。</p><ul><li>第一组</li><li>第二组</li></ul>');
    expect(title).toBe('2. 三大核心实验发现');
    expect(html).not.toContain(title);
    expect(html).toContain('<strong>“共情”</strong>');
    expect(html).toContain('<strong>慈悲</strong>');
    expect(html).toContain('<ul><li>第一组</li><li>第二组</li></ul>');
    expect(plain).toContain('2. 三大核心实验发现\n对比“共情”与慈悲。');
  });
  it('recognizes natural slide headings and preserves ordinary first sentences and numbered lists',()=>{
    const {title,plain,html}=read('3. 框架效应（Framing Effects）的核心结论 (Page 39)<br>同一结果会改变偏好。');
    expect(title).toContain('3. 框架效应');
    expect(plain).toContain(title);
    expect(html).toContain('同一结果会改变偏好。');
    expect(read('这是一句话。<br>后续内容').title).toBe('讲义笔记');
    expect(read('<strong>这是一句话。</strong><br>后续内容').title).toBe('讲义笔记');
    expect(read('1. 第一组\n2. 第二组').html).toContain('<ol><li>第一组</li><li>第二组</li></ol>');
    expect(read('一句短笔记').html).toContain('一句短笔记');
    expect(formatNote('简单来说，这是一场面试。','原文便签').title).toBe('白话讲解');
  });
  it('renders formulas, copied KaTeX, superscripts, GFM tables and HTML tables without duplicate math',()=>{
    const {plain,html}=read('## 效应量\n\n$0% \\sim 100%$，\\(p < .05\\)。<br>H<sub>2</sub>O、x<sup>2</sup>。<span class="katex"><math><annotation>\\eta_G^2</annotation></math><span>重复排版</span></span>\n\n|脑区|描述|\n|---|---|\n|**AI**|前脑岛|\n\n<table><tr><th>实验</th><th>结果</th></tr><tr><td>**对照**</td><td><b>保留</b></td></tr></table>');
    expect(html.match(/class="katex"/g)).toHaveLength(3);
    expect(html).toContain('<mn>100</mn>');
    expect(html).toContain('<sub>2</sub>');
    expect(html).toContain('<sup>2</sup>');
    expect(html.match(/<table>/g)).toHaveLength(2);
    expect(html).toContain('<strong>AI</strong>');
    expect(html).toContain('<strong>对照</strong>');
    expect(plain).toContain('实验\t结果');
    expect(plain).toContain('H_2O、x^2');
    expect(plain).toContain('\\eta_G^2');
    expect(plain).not.toContain('重复排版');
  });
  it('never renders pasted scripts, URLs, images, events, embeds or style attributes',()=>{
    const {html,plain}=read('<script>alert(1)</script><img src="https://bad.test" onerror="alert(1)"><iframe src="https://bad.test">bad</iframe><style>body{}</style><b style="background:url(https://bad.test)" onclick="alert(1)">重点</b>。![图](https://bad.test/a.png) [文字](javascript:alert(1))');
    expect(html).toContain('<strong>重点</strong>');
    expect(plain).toContain('文字');
    expect(html+plain).not.toMatch(/bad\.test|alert|onclick|javascript|<img|<script|<a |<style|<iframe|<embed/);
  });
  it('preserves block-first notes and never turns a table or pasted list into a title',()=>{
    const {title,html}=read('<table><tr><th>表头</th></tr><tr><td>描述</td></tr></table><p>结论</p>');
    expect(title).toBe('讲义笔记');
    expect(html).toContain('<table>');
    expect(html).toContain('结论');
    const numbered=read('<ol start="3"><li>原文</li></ol><div>解释</div>');
    expect(numbered.title).toBe('讲义笔记');
    expect(numbered.html).toContain('<ol start="3"><li>原文</li></ol>');
  });
  it('keeps comparisons and pasted span emphasis while discarding third party CSS',()=>{
    const {html,plain}=read('## 概率\n\n若 $p<q$ 则 <span style="font-weight:700;background:url(https://bad.test/a)">检查</span>后续条件。');
    expect(plain).toContain('若 p<q 则 检查后续条件。');
    expect(html).toContain('<strong>检查</strong>');
    expect(html).not.toContain('bad.test');
  });
});
