import{d as n,n as c}from"./chunk-A3Z4NCFG.js";import{f as l}from"./chunk-S2XZQPRP.js";import{b as i}from"./chunk-WSJYDOZ4.js";import{k as a}from"./chunk-56T7T76F.js";import{a as x,b as y}from"./chunk-VM7T42HG.js";import{f as g}from"./chunk-NA5WY7WT.js";var e=g(y(),1);var t=g(x(),1);var S=({address:r,showCopyIcon:p,url:m,className:d})=>{let[o,f]=(0,t.useState)(!1);function h(s){s.stopPropagation(),navigator.clipboard.writeText(r).then((()=>f(!0))).catch(console.error)}return(0,t.useEffect)((()=>{if(o){let s=setTimeout((()=>f(!1)),3e3);return()=>clearTimeout(s)}}),[o]),(0,e.jsxs)(u,m?{children:[(0,e.jsx)(C,{title:r,className:d,href:`${m}/address/${r}`,target:"_blank",children:a(r)}),p&&(0,e.jsx)(l,{onClick:h,size:"sm",style:{gap:"0.375rem"},children:(0,e.jsxs)(e.Fragment,o?{children:["Copied",(0,e.jsx)(n,{size:16})]}:{children:["Copy",(0,e.jsx)(c,{size:16})]})})]}:{children:[(0,e.jsx)(z,{title:r,className:d,children:a(r)}),p&&(0,e.jsx)(l,{onClick:h,size:"sm",style:{gap:"0.375rem",fontSize:"14px"},children:(0,e.jsxs)(e.Fragment,o?{children:["Copied",(0,e.jsx)(n,{size:14})]}:{children:["Copy",(0,e.jsx)(c,{size:14})]})})]})},u=i.span`
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
`,z=i.span`
  font-size: 14px;
  font-weight: 500;
  color: var(--privy-color-foreground);
`,C=i.a`
  font-size: 14px;
  color: var(--privy-color-foreground);
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
`;export{S as a};
