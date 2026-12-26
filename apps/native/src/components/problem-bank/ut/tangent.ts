// A clean schematic in the original coordinate system. The green curve
// has the stated value and tangent at the given point.
const art = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 360" width="1120" height="720">
<rect width="560" height="360" fill="white"/>
<g fill="none" stroke="#202936" stroke-width="1.8">
 <path d="M22 301H544m-9 -5 9 5-9 5 M76 335V16m-5 10 5-10 5 10"/>
 <path stroke="#296e54" stroke-width="2.8" d="M218 39.06417777777777 Q374 295.5143111111111 530 201.52604444444447"/>
 <path d="M186 23.222 L458 325.444"/>
 <path stroke="#63778e" stroke-dasharray="5,4" stroke-width="1.3" d="M76 141H292V301 M76 181H328V301"/>
 <path d="M292 258h36m-6 -4 6 4-6 4m-24 -8-6 4 6 4"/>
</g>
<g fill="#1f4c80"><circle cx="76" cy="141" r="4"/><circle cx="76" cy="181" r="4"/><circle cx="292" cy="141" r="4"/><circle cx="328" cy="181" r="4"/><circle cx="328" cy="301" r="4"/></g>
<g font-family="Times New Roman, serif" font-size="21" font-style="italic" text-anchor="middle" fill="#182637">
 <text x="54" y="148">A</text><text x="54" y="187">B</text><text x="328" y="327">C</text><text x="310" y="249">h</text><text x="292" y="327" font-style="normal">3</text>
 <text x="477" y="185">f(x)</text><text x="96" y="30">y</text><text x="538" y="325">x</text>
</g></svg>`;
export const tangentImage = 'data:image/svg+xml;base64,' + btoa(art);
