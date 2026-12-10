import type {
  CreateInterestResponse,
  CreateInterestSubmission,
  InterestRequestDetail,
  LeadDetailResponse,
} from "@daya/shared";
import { api } from "./client";

export async function submitInterest(payload: CreateInterestSubmission): Promise<CreateInterestResponse> {
  const { data } = await api.post<CreateInterestResponse>("/interest", payload);
  return data;
}

export async function getInterest(interestId: string): Promise<InterestRequestDetail> {
  const { data } = await api.get<LeadDetailResponse>(`/interest/${interestId}`);
  return data.interest;
}
