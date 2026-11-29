import { CaseDocumentRequest } from '../src/workflow/case.entity';
import { OFFICER_NAME, statementWorld } from './fixtures/statement-world';

describe('workflow-document-requests', () => {
  const {
    w,
    signIn,
    tenant,
    submitted,
    referred,
    requestDocuments,
    detail,
    openRequests,
    seededCase,
    expectProblem,
  } = statementWorld();

  it('Officer requests bank statements on a referred case', async () => {
    const t = await tenant();
    const { c } = await referred(t);

    const res = await requestDocuments(c.id, t.officerToken);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      documentType: 'bank_statements',
      status: 'open',
      requestedBy: OFFICER_NAME,
    });
    expect((await detail(c.id, t.officerToken)).body.stage).toBe('review');
  });

  it('An unknown document type is refused', async () => {
    const t = await tenant();
    const { c } = await referred(t);

    expectProblem(await requestDocuments(c.id, t.officerToken, 'payslip'), 400);
    expect(await openRequests(c)).toBe(0);
  });

  it('A second request while one is open returns 409', async () => {
    const t = await tenant();
    const { c } = await referred(t);
    expect((await requestDocuments(c.id, t.officerToken)).status).toBe(201);

    expectProblem(await requestDocuments(c.id, t.officerToken), 409);
    expect(await openRequests(c)).toBe(1);
  });

  it('A case not in review returns 409 for a request', async () => {
    const t = await tenant();
    const { c } = await submitted(t, 'SYN-F1-PRIME', 'offer');

    expectProblem(await requestDocuments(c.id, t.officerToken), 409);
    expect(
      await w.db.getRepository(CaseDocumentRequest).countBy({ tenantId: c.tenantId, caseId: c.id }),
    ).toBe(0);
  });

  it('The request appears in the case history', async () => {
    const t = await tenant();
    const { c } = await referred(t);

    expect((await requestDocuments(c.id, t.officerToken)).status).toBe(201);
    const { activity } = (await detail(c.id, t.officerToken)).body;

    expect(activity.at(-1)).toMatchObject({
      actor: OFFICER_NAME,
      action: 'Requested bank statements, 3 months',
      stageBefore: 'review',
      stageAfter: 'review',
    });
  });

  it('Approver and ops users get 403 requesting documents', async () => {
    const two = await seededCase('Synthetic Applicant Two');

    for (const username of ['approver', 'ops'])
      expectProblem(await requestDocuments(two.id, await signIn(username)), 403);
    expect(await openRequests(two)).toBe(0);
  });

  it("Another tenant's case returns 404 for a request", async () => {
    const a = await tenant();
    const b = await tenant();
    const { c } = await referred(b);

    expectProblem(await requestDocuments(c.id, a.officerToken), 404);
    expect(
      await w.db.getRepository(CaseDocumentRequest).countBy({ tenantId: c.tenantId, caseId: c.id }),
    ).toBe(0);
  });

  it('Case detail shows the open request', async () => {
    const t = await tenant();
    const { c } = await referred(t);
    expect((await requestDocuments(c.id, t.officerToken)).status).toBe(201);

    const res = await detail(c.id, t.officerToken);

    expect(res.status).toBe(200);
    expect(res.body.documentRequest).toMatchObject({
      documentType: 'bank_statements',
      status: 'open',
      requestedBy: OFFICER_NAME,
    });
  });
});
