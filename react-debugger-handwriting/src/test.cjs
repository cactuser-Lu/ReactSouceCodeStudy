const parser = require('@babel/parser');

const ast = parser.parse(
	`
    const element = (
      <>
        <div>1</div>
        <div>2</div>
      </>
    );
  `,
	{
		sourceType: 'module',
		plugins: ['jsx']
	}
);

console.log(ast.program.body[0].declarations[0].init);
